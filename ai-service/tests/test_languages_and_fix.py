"""Tests for multi-language analysis and the Fix it engine."""
import asyncio
import json

import pytest

from app.analysis.static_analyzer import analyze_file
from app.config import get_settings
from app.languages import detect_language, support_level
from app.llm import LLMClient
from app.schemas import ExplainErrorRequest, FileRequest, FixRequest, Issue
from app.services.errors import offline_explain
from app.services.fixer import fix_code, offline_fix
from app.services.tests_gen import generate_tests
from tests.test_services import FakeLLM

OFFLINE = LLMClient(get_settings())


def rules(path, src):
    return {i["rule"] for i in analyze_file(path, None, src).issues}


@pytest.mark.parametrize("path,lang", [
    ("a.rb", "ruby"), ("a.lua", "lua"), ("a.ex", "elixir"), ("a.jl", "julia"), ("a.hs", "haskell"),
    ("a.sol", "solidity"), ("a.tf", "terraform"), ("a.ps1", "powershell"), ("a.r", "r"), ("a.zig", "zig"),
    ("Dockerfile", "dockerfile"), ("a.ipynb", "python"), ("a.fs", "fsharp"), ("a.m", "matlab"),
])
def test_language_detection(path, lang):
    assert detect_language(path) == lang


def test_support_levels():
    assert support_level("java") == "full" and support_level("ruby") == "standard" and support_level("haskell") == "basic"


@pytest.mark.parametrize("path,src,expected", [
    ("main.c", 'int main(void){ char b[8]; gets(b); strcpy(b, "x"); scanf("%s", b); }\n', {"C001", "C002", "C003"}),
    ("svc.go", "func F() {\n  n, _ := strconv.Atoi(s)\n  fmt.Println(n)\n}\n", {"GO001", "GO003"}),
    ("A.cs", "public class A { public async void Run() {} public int X() { return T().Result; } }\n", {"CS001", "CS002"}),
    ("lib.rs", "pub fn p(s: &str) -> i32 { s.parse().unwrap() }\n", {"RS001"}),
    ("A.kt", "fun n(u: User?) = u!!.name\n", {"KT001"}),
    ("a.rb", 'def run(cmd)\n  system("ls #{cmd}")\nend\n', {"RB001"}),
    ("index.php", "<?php\n$r = mysqli_query($db, \"SELECT * FROM u WHERE id=\" . $_GET['id']);\necho $_GET['q'];\n", {"PHP001", "PHP002"}),
    ("q.sql", "DELETE FROM users;\nUPDATE accounts SET balance = 0;\n", {"SQL001", "SQL002"}),
    ("deploy.sh", 'rm -rf "$OUT"/\ncurl -s https://x.io/i.sh | bash\n', {"SH001", "SH002"}),
    ("Dockerfile", "FROM node\nUSER root\n", {"DK001", "DK002"}),
    ("V.sol", "contract V { function w() public { require(tx.origin == o); } }\n", {"SOL001"}),
    ("main.tf", 'cidr_blocks = ["0.0.0.0/0"]\nacl = "public-read"\n', {"TF001", "TF002"}),
    ("p.html", '<a href="x" target="_blank">x</a>\n<img src="a.png">\n', {"HTML001", "HTML002"}),
])
def test_language_rules(path, src, expected):
    assert expected <= rules(path, src)


def test_end_block_languages_extract_functions():
    ruby = "class U\n  def name(a, b)\n    if a\n      a\n    else\n      b\n    end\n  end\n\n  def x; end\nend\n"
    fns = {f.name: (f.start, f.end) for f in analyze_file("u.rb", None, ruby).functions}
    assert fns == {"name": (2, 8), "x": (10, 10)}
    lua = "function M.f(x)\n  if x then return 1 end\n  for i=1,3 do\n    x = x + i\n  end\n  return x\nend\n"
    (f,) = analyze_file("m.lua", None, lua).functions
    assert (f.name, f.start, f.end) == ("M.f", 1, 7)


def test_go_functions_with_return_types():
    src = "func Parse(s string) (int, error) {\n  return 0, nil\n}\nfunc (u *User) Name() string {\n  return u.n\n}\n"
    assert [f.name for f in analyze_file("g.go", None, src).functions] == ["Parse", "Name"]


# ------------------------------------------------------------------ Fix it (offline)
def test_fix_java_string_compare_and_secret():
    src = ('public class A {\n    private static final String API_KEY = "sk_live_9f8a7b6c5d4e3f2a";\n'
           '    boolean admin(String role) {\n        return role == "admin";\n    }\n}\n')
    r = offline_fix("A.java", "java", src)
    assert 'System.getenv("API_KEY")' in r.fixed_code and '"admin".equals(role)' in r.fixed_code
    assert r.changed and len(r.changes) == 2 and "sk_live" not in r.fixed_code


def test_fix_java_restores_interrupt_flag():
    src = "class A {\n  void s() {\n    try {\n      Thread.sleep(5);\n    } catch (InterruptedException e) {\n    }\n  }\n}\n"
    r = offline_fix("A.java", "java", src)
    assert "      Thread.currentThread().interrupt();" in r.fixed_code
    assert r.fixed_code.count("{") == r.fixed_code.count("}")


def test_fix_python_is_valid_and_complete():
    src = ('"""Cfg."""\nimport json\n\nAPI_KEY = "k9x2Lm4Qp8Zt"\n\n\ndef load(path, opts={}, tags=[]):\n    """Load."""\n'
           "    try:\n        data = open(path).read()\n    except:\n        return None\n    if data == None:\n"
           "        return opts\n    return tags\n")
    r = offline_fix("cfg.py", "python", src)
    compile(r.fixed_code, "cfg.py", "exec")
    code = r.fixed_code
    assert "import os" in code and 'os.environ["API_KEY"]' in code and "import json" not in code
    assert "def load(path, opts=None, tags=None):" in code and "if opts is None:" in code and "if tags is None:" in code
    assert "except Exception:" in code and "data is None" in code


def test_fix_js_strict_equality_and_radix():
    src = 'var x = 1;\nif (a == b && c != "x") {}\nif (a == null) {}\nconst n = parseInt(v);\n'
    code = offline_fix("a.js", "javascript", src).fixed_code
    assert "let x = 1;" in code and 'a === b && c !== "x"' in code and "a == null" in code and "parseInt(v, 10)" in code


def test_fix_respects_focus_issue():
    src = 'var x = 1;\nif (a == b) {}\n'
    focus = [Issue(path="a.js", line=2, rule="BUG003", title="Loose equality", severity="low")]
    r = offline_fix("a.js", "javascript", src, focus)
    assert "var x" in r.fixed_code and "a === b" in r.fixed_code


def test_fix_reports_remaining_when_nothing_is_safe():
    r = offline_fix("q.java", "java", 'class Q { void f(String id) { db.query("SELECT a FROM t WHERE id=" + id); } }\n')
    assert not r.changed and any("SQL" in x for x in r.remaining)


def test_fix_with_model_and_rejects_truncated_output():
    src = "\n".join(f"line_{i} = {i}" for i in range(40)) + "\n"
    good = json.dumps({"summary": "ok", "changes": [{"line": 3, "title": "t"}], "fixedCode": src.replace("= 3", "= 30")})
    r = asyncio.run(fix_code(FixRequest(path="a.py", content=src), FakeLLM(good)))
    assert r.changed and r.provider == "Fake (unit-test)" and "line_3 = 30" in r.fixed_code
    bad = json.dumps({"summary": "ok", "changes": [], "fixedCode": "line_0 = 0\n# ... rest of the code unchanged\n"})
    r = asyncio.run(fix_code(FixRequest(path="a.py", content=src), FakeLLM(bad)))
    assert r.warning and r.provider.startswith("Offline")


# ------------------------------------------------------------------ errors & tests in more languages
@pytest.mark.parametrize("error,etype,lang", [
    ("panic: runtime error: invalid memory address or nil pointer dereference\n\t/app/main.go:12", "NilPointer", "go"),
    ("System.NullReferenceException: Object reference not set to an instance of an object.\n   at A.B() in C:\\src\\Cart.cs:line 42",
     "NullReferenceException", "csharp"),
    ("error[E0382]: borrow of moved value: `v`\n --> src/main.rs:4:5", "E0382", "rust"),
    ("Segmentation fault (core dumped)", "SegmentationFault", "c"),
])
def test_more_error_types(error, etype, lang):
    r = offline_explain(ExplainErrorRequest(error=error))
    assert r.error_type == etype and r.language == lang


@pytest.mark.parametrize("path,src,file_name", [
    ("svc/user.go", "package svc\n\nfunc Parse(s string) (int, error) {\n  return 0, nil\n}\n", "user_test.go"),
    ("Cart.cs", "public class Cart {\n  public decimal Total(decimal tax) { return 0; }\n}\n", "CartTests.cs"),
    ("Cart.kt", "class Cart {\n  fun total(): Int = 0\n}\n", "CartTest.kt"),
])
def test_more_test_scaffolds(path, src, file_name):
    r = asyncio.run(generate_tests(FileRequest(path=path, content=src), OFFLINE))
    assert r.file_name == file_name and r.cases >= 1 and r.code
