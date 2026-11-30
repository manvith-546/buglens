from app.analysis.rules import find_secret
from app.analysis.static_analyzer import analyze_file, analyze_project, classify_lines, compute_score

JAVA = '''package com.acme.billing;

import java.util.*;

public class InvoiceService {
    private static final String API_KEY = "sk_live_9f8a7b6c5d4e3f2a1b0c";

    public List<Invoice> find(String customer) {
        String sql = "SELECT * FROM invoices WHERE customer = '" + customer + "'";
        try {
            return jdbc.query(sql);
        } catch (Exception e) {
        }
        return null;
    }

    public boolean isAdmin(String role) {
        if (role == "admin") {
            return true;
        }
        return false;
    }

    public String render(List<String> rows) {
        String out = "";
        for (String r : rows) {
            out += "<li>" + r + "</li>";
        }
        System.out.println(out);
        return out;
    }
}
'''

PY = '''import os
import json
import subprocess


def load(path, cache={}):
    try:
        with open(path) as fh:
            return json.load(fh)
    except:
        pass


def run(cmd):
    subprocess.run(cmd, shell=True)
    if cmd == None:
        return eval(cmd)
    for i in range(len(cmd)):
        print(cmd[i])
'''

JS = '''export async function syncUsers(ids) {
  for (const id of ids) {
    await api.fetchUser(id);
  }
  ids.forEach(async (id) => { await save(id); });
  if (ids.length == 0) {
    document.getElementById("out").innerHTML = ids.join(",");
  }
  const query = `SELECT * FROM users WHERE id = ${ids[0]}`;
  console.log(query);
  return parseInt(ids[0]);
}

const add = (a, b) => {
  return a + b;
};
'''


def rules_of(report):
    return {i["rule"] for i in report.issues}


def test_java_findings():
    r = analyze_file("src/main/java/com/acme/billing/InvoiceService.java", None, JAVA)
    rules = rules_of(r)
    assert {"SEC001", "SEC003", "BUG001", "BUG002", "PERF002", "MNT002", "MNT010"} <= rules
    names = {f.name for f in r.functions}
    assert {"find", "isAdmin", "render"} <= names
    assert r.language == "java"


def test_python_findings():
    r = analyze_file("app/loader.py", None, PY)
    rules = rules_of(r)
    assert {"BUG001", "BUG004", "SEC006", "BUG009", "SEC004", "PERF003", "MNT011"} <= rules
    unused = [i for i in r.issues if i["rule"] == "MNT011"]
    assert any("os" in i["message"] for i in unused)
    assert {f.name for f in r.functions} == {"load", "run"}


def test_python_syntax_error_is_reported():
    r = analyze_file("broken.py", None, "def oops(:\n    pass\n")
    assert any(i["rule"] == "BUG000" and i["severity"] == "critical" for i in r.issues)


def test_javascript_findings():
    r = analyze_file("web/src/sync.js", None, JS)
    rules = rules_of(r)
    assert {"PERF001", "BUG006", "BUG003", "SEC005", "SEC003", "MNT002", "BUG007"} <= rules
    assert {"syncUsers", "add"} <= {f.name for f in r.functions}


def test_comment_classification_ignores_globs_in_strings():
    lines = ['http.authorizeHttpRequests(a -> a.requestMatchers("/api/**").permitAll());', "int x = 1;"]
    assert classify_lines(lines, "java") == ["code", "code"]


def test_secret_detection_skips_placeholders():
    assert find_secret('password = "hunter2-Prod!"') == "password"
    assert find_secret('password = "changeme"') is None
    assert find_secret("password = os.environ['DB_PASSWORD']") is None
    assert find_secret("spring.datasource.password=${DB_PASSWORD}", config_file=True) is None
    assert find_secret("jwt.secret=k3J9xQ2mZ7vB1nR8", config_file=True) == "jwt.secret"


def test_project_report_shape_and_score():
    result = analyze_project([
        ("InvoiceService.java", None, JAVA), ("loader.py", None, PY), ("sync.js", None, JS),
        ("README.md", None, "# Demo\n"), ("application.yml", None, "spring:\n  datasource:\n    password: Sup3rS3cretPw\n"),
    ])
    assert 0 <= result["quality_score"] <= 100
    assert result["grade"] in "ABCDF"
    assert result["metrics"]["files"] == 5
    assert {l["key"] for l in result["languages"]} == {"java", "python", "javascript"}
    assert result["severity_counts"]["critical"] >= 2  # Java key + YAML password
    assert result["hotspots"] and result["hotspots"][0]["issues"] > 0
    assert result["issues"][0]["severity"] == "critical"


def test_clean_code_scores_high():
    clean = '"""Math helpers."""\n\n\ndef add(a: int, b: int) -> int:\n    """Return the sum."""\n    return a + b\n'
    result = analyze_project([("mathx.py", None, clean)])
    assert result["quality_score"] >= 90
    assert compute_score(1000, [], 2.0, 0.2, 0)["grade"] == "A"


def test_no_false_positive_for_ternary_strings_and_optional_imports():
    jsx = "<input autoComplete={isRegister ? 'new-password' : 'current-password'} />\n"
    assert not [i for i in analyze_file("Auth.jsx", None, jsx).issues if i["rule"] == "SEC001"]
    py = "try:\n    from dotenv import load_dotenv\nexcept ImportError:\n    pass\n"
    assert not [i for i in analyze_file("cfg.py", None, py).issues if i["rule"] == "BUG001"]
    swallowed = "def f():\n    try:\n        g()\n    except ValueError:\n        pass\n"
    assert [i for i in analyze_file("x.py", None, swallowed).issues if i["rule"] == "BUG001"]
