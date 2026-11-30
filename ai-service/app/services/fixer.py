"""Fix it: corrected code for a file.

Offline, only fixes that are safe to apply mechanically are made (for example `==` to `===`,
`== None` to `is None`, `gets()` to `fgets()`, secrets moved to environment variables). Every
other finding is listed as remaining. With a model connected, the model rewrites the file and
the result is validated before it is returned; if validation fails the offline result is used.
"""
from __future__ import annotations

import ast
import re
from dataclasses import dataclass, field

from app.analysis.static_analyzer import analyze_file
from app.config import get_settings
from app.json_utils import strip_fences
from app.languages import detect_language
from app.llm import LLMClient
from app.prompts import FIX
from app.schemas import FixChange, FixRequest, FixResponse, Issue
from app.services.common import ask_json, fallback_warning, to_int

OFFLINE = "Offline engine (safe auto-fixes)"
_STR = re.compile(r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|`(?:\\.|[^`\\])*`')
_PLACEHOLDER = re.compile(r"^\s*(?://|#|--)?\s*(?:\.\.\.|…)\s*(?:rest of|unchanged|existing code)?.*$|rest of (?:the )?(?:code|file) unchanged", re.I)


@dataclass
class Plan:
    lines: list[str]
    replace: dict[int, str] = field(default_factory=dict)  # 0-based index -> new text
    insert_before: dict[int, list[str]] = field(default_factory=dict)
    insert_after: dict[int, list[str]] = field(default_factory=dict)
    changes: list[FixChange] = field(default_factory=list)
    fixed_keys: set[tuple[int, str]] = field(default_factory=set)

    def line(self, i: int) -> str:
        value = self.replace.get(i, self.lines[i])
        return self.lines[i] if value is None else value

    def set(self, i: int, text: str, title: str, description: str, rule: str) -> None:
        if text != self.line(i):
            self.replace[i] = text
            self.changes.append(FixChange(line=i + 1, title=title, description=description))
            self.fixed_keys.add((i + 1, rule))

    def delete(self, i: int, title: str, description: str, rule: str) -> None:
        self.replace[i] = None  # type: ignore[assignment]
        self.changes.append(FixChange(line=i + 1, title=title, description=description))
        self.fixed_keys.add((i + 1, rule))

    def build(self) -> str:
        out: list[str] = []
        for i, text in enumerate(self.lines):
            out.extend(self.insert_before.get(i, []))
            new = self.replace.get(i, text)
            if new is not None:
                out.append(new)
            out.extend(self.insert_after.get(i, []))
        return "\n".join(out)


def env_name(name: str) -> str:
    snake = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).replace("-", "_").replace(".", "_")
    return re.sub(r"_+", "_", snake).upper().strip("_")


def sub_outside_strings(line: str, pattern: str, repl) -> str:
    """Apply a regex substitution only to the parts of a line that are not string literals."""
    out, pos = [], 0
    for m in _STR.finditer(line):
        out.append(re.sub(pattern, repl, line[pos:m.start()]))
        out.append(m.group(0))
        pos = m.end()
    out.append(re.sub(pattern, repl, line[pos:]))
    return "".join(out)


def indent_of(text: str) -> str:
    return text[: len(text) - len(text.lstrip())]


# ------------------------------------------------------------------ language fixers
def _fix_java_like(plan: Plan, by_line: dict[int, set[str]], language: str) -> None:
    for i in range(len(plan.lines)):
        rules = by_line.get(i + 1, set())
        text = plan.line(i)
        if "BUG002" in rules:
            expr = r"([\w.]+(?:\(\))?)"
            lit = r'("(?:[^"\\]|\\.)*")'
            new = re.sub(rf"{expr}\s*==\s*{lit}", r"\2.equals(\1)", text)
            new = re.sub(rf"{lit}\s*==\s*{expr}", r"\1.equals(\2)", new)
            new = re.sub(rf"{expr}\s*!=\s*{lit}", r"!\2.equals(\1)", new)
            new = re.sub(rf"{lit}\s*!=\s*{expr}", r"!\1.equals(\2)", new)
            plan.set(i, new, "Compare strings with equals()",
                     "== compares object references; equals() compares the text. Literal first, so null is safe.", "BUG002")
        if "SEC001" in rules:
            m = re.match(r'^(\s*(?:(?:private|public|protected|static|final|const|val|var)\s+)*(?:String\s+)?(\w+)\s*(?::\s*String\s*)?=\s*)"[^"]*"(\s*;?.*)$', text)
            if m:
                plan.set(i, f'{m.group(1)}System.getenv("{env_name(m.group(2))}"){m.group(3)}',
                         "Secret moved to an environment variable",
                         f"The literal value was removed. Set {env_name(m.group(2))} in the environment and rotate the old secret.",
                         "SEC001")
        if "BUG001" in rules and re.search(r"catch\s*\(\s*(?:final\s+)?InterruptedException\s+(\w+)\s*\)\s*\{\s*$", text):
            plan.insert_after.setdefault(i, []).append(indent_of(text) + "    Thread.currentThread().interrupt();")
            plan.changes.append(FixChange(line=i + 1, title="Restore the interrupt flag",
                                          description="Swallowing InterruptedException hides shutdown requests; the flag is now restored."))
            plan.fixed_keys.add((i + 1, "BUG001"))
        if language == "csharp" and "CS001" in rules:
            plan.set(i, re.sub(r"\basync\s+void\b", "async Task", text), "async void changed to async Task",
                     "Callers can now await the method and observe its exceptions.", "CS001")


def _fix_js(plan: Plan, by_line: dict[int, set[str]]) -> None:
    for i in range(len(plan.lines)):
        rules = by_line.get(i + 1, set())
        text = plan.line(i)
        if "BUG003" in rules:
            new = sub_outside_strings(text, r"(?<![=!<>])==(?!=)(?!\s*null\b)", "===")
            new = sub_outside_strings(new, r"!=(?!=)(?!\s*null\b)", "!==")
            plan.set(i, new, "Strict equality", "== and != coerce types; === and !== compare value and type.", "BUG003")
            text = plan.line(i)
        if "MNT009" in rules:
            plan.set(i, re.sub(r"^(\s*)var\s+", r"\1let ", text), "var replaced with let",
                     "let is block-scoped, which avoids hoisting surprises.", "MNT009")
            text = plan.line(i)
        if "BUG007" in rules:
            plan.set(i, re.sub(r"\bparseInt\(\s*([^,()]+?)\s*\)", r"parseInt(\1, 10)", text), "parseInt with radix 10",
                     "The radix makes parsing predictable for inputs with leading zeros.", "BUG007")
            text = plan.line(i)
        if "SEC001" in rules:
            m = re.match(r"^(\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*(?::\s*string\s*)?=\s*)(['\"`])[^'\"`]*\3(\s*;?.*)$", text)
            if m:
                plan.set(i, f"{m.group(1)}process.env.{env_name(m.group(2))}{m.group(4)}",
                         "Secret moved to an environment variable",
                         f"Set {env_name(m.group(2))} in your environment (or .env) and rotate the old value.", "SEC001")
                text = plan.line(i)
        _fix_html_attrs(plan, i, rules)


def _fix_html_attrs(plan: Plan, i: int, rules: set[str]) -> None:
    text = plan.line(i)
    if "HTML001" in rules:
        new = re.sub(r"""(<a\b[^>]*?)(target=["']_blank["'])(?![^>]*\brel=)""", r'\1\2 rel="noopener noreferrer"', text)
        plan.set(i, new, 'Added rel="noopener noreferrer"', "The new tab can no longer control this page through window.opener.", "HTML001")
        text = plan.line(i)
    if "HTML002" in rules:
        plan.set(i, re.sub(r"<img\b(?![^>]*\balt=)", '<img alt=""', text), "Added alt text",
                 'Empty alt marks the image as decorative; replace it with a description if the image carries meaning.', "HTML002")


def _fix_python(plan: Plan, by_line: dict[int, set[str]], content: str, unused: dict[int, str]) -> None:
    for i in range(len(plan.lines)):
        rules = by_line.get(i + 1, set())
        text = plan.line(i)
        if "MNT011" in rules and i + 1 in unused:
            name = re.escape(unused[i + 1])
            if re.match(rf"^\s*(?:import\s+{name}|import\s+[\w.]+\s+as\s+{name}|from\s+[\w.]+\s+import\s+\w+(?:\s+as\s+{name})?|from\s+[\w.]+\s+import\s+{name})\s*(?:#.*)?$", text):
                plan.delete(i, f"Removed unused import {unused[i + 1]}", "Nothing in the file uses it.", "MNT011")
                continue
        if "BUG009" in rules:
            new = sub_outside_strings(text, r"\s*!=\s*None\b", " is not None")
            new = sub_outside_strings(new, r"\s*==\s*None\b", " is None")
            plan.set(i, new, "Compare to None with is", "`is None` cannot be fooled by a custom __eq__.", "BUG009")
            text = plan.line(i)
        if "BUG001" in rules and re.match(r"^\s*except\s*:", text):
            plan.set(i, re.sub(r"^(\s*)except\s*:", r"\1except Exception:", text), "Bare except narrowed",
                     "except Exception no longer catches KeyboardInterrupt and SystemExit. Log or handle the error here.", "BUG001")
            text = plan.line(i)
        if "SEC010" in rules and "Loader" not in text:
            plan.set(i, text.replace("yaml.load(", "yaml.safe_load("), "yaml.safe_load",
                     "safe_load only builds plain data types, so a malicious file cannot run code.", "SEC010")
            text = plan.line(i)
        if "SEC001" in rules:
            m = re.match(r"""^(\s*)([A-Za-z_]\w*)\s*(?::\s*str\s*)?=\s*(['"])[^'"]*\3\s*(#.*)?$""", text)
            if m:
                plan.set(i, f'{m.group(1)}{m.group(2)} = os.environ["{env_name(m.group(2))}"]',
                         "Secret moved to an environment variable",
                         f"Set {env_name(m.group(2))} before running and rotate the old value.", "SEC001")
                _ensure_python_import(plan, content, "os")
    _fix_python_mutable_defaults(plan, by_line, content)


def _ensure_python_import(plan: Plan, content: str, module: str) -> None:
    if re.search(rf"^\s*(?:import\s+{module}\b|from\s+{module}\s+import\b|import\s+[\w, ]*\b{module}\b)", content, re.M):
        return
    if any(f"import {module}" in "".join(v) for v in plan.insert_before.values()):
        return
    try:
        tree = ast.parse(content)
    except SyntaxError:
        return
    at = 0
    imports = [n for n in tree.body if isinstance(n, (ast.Import, ast.ImportFrom))]
    if imports:
        plan.insert_after.setdefault(imports[-1].end_lineno - 1, []).append(f"import {module}")
        return
    if tree.body and isinstance(tree.body[0], ast.Expr) and isinstance(getattr(tree.body[0], "value", None), ast.Constant):
        plan.insert_after.setdefault(tree.body[0].end_lineno - 1, []).append(f"import {module}")
        return
    plan.insert_before.setdefault(at, []).append(f"import {module}")


def _fix_python_mutable_defaults(plan: Plan, by_line: dict[int, set[str]], content: str) -> None:
    try:
        tree = ast.parse(content)
    except SyntaxError:
        return
    for fn in ast.walk(tree):
        if not isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        positional = [*fn.args.posonlyargs, *fn.args.args]
        pairs = list(zip(positional[len(positional) - len(fn.args.defaults):], fn.args.defaults))
        pairs += [(a, d) for a, d in zip(fn.args.kwonlyargs, fn.args.kw_defaults) if d is not None]
        mutable = [(a, d) for a, d in pairs if (isinstance(d, (ast.List, ast.Dict, ast.Set)) or (
            isinstance(d, ast.Call) and isinstance(d.func, ast.Name) and d.func.id in {"list", "dict", "set"}))
            and "BUG004" in by_line.get(d.lineno, set()) and d.lineno == d.end_lineno]
        if not mutable or not fn.body or fn.body[0].lineno == fn.lineno:
            continue  # one-line functions are left alone
        # Replace defaults right-to-left so column offsets on the same line stay valid.
        for arg, d in sorted(mutable, key=lambda x: (x[1].lineno, -x[1].col_offset)):
            idx = d.lineno - 1
            text = plan.line(idx)
            src = plan.lines[idx][d.col_offset:d.end_col_offset]
            if text[d.col_offset:d.end_col_offset] == src:
                plan.replace[idx] = text[:d.col_offset] + "None" + text[d.end_col_offset:]
        first = fn.body[0]
        body_start = first
        if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(first.value.value, str):
            target_after = first.end_lineno - 1
            body_start = fn.body[1] if len(fn.body) > 1 else first
        else:
            target_after = None
        indent = " " * body_start.col_offset
        block = []
        for arg, d in mutable:
            src = ast.get_source_segment(content, d) or "[]"
            block += [f"{indent}if {arg.arg} is None:", f"{indent}    {arg.arg} = {src}"]
            plan.changes.append(FixChange(line=d.lineno, title=f"Mutable default for {arg.arg}",
                                          description=f"The default is now None and a fresh {src} is created on each call."))
            plan.fixed_keys.add((d.lineno, "BUG004"))
        if target_after is not None:
            plan.insert_after.setdefault(target_after, []).extend(block)
        else:
            plan.insert_before.setdefault(first.lineno - 1, []).extend(block)


def _fix_c(plan: Plan, by_line: dict[int, set[str]]) -> None:
    for i in range(len(plan.lines)):
        if "C001" in by_line.get(i + 1, set()):
            plan.set(i, re.sub(r"\bgets\s*\(\s*(\w+)\s*\)", r"fgets(\1, sizeof(\1), stdin)", plan.line(i)),
                     "gets() replaced with fgets()",
                     "fgets stops at the buffer size. Note: it keeps the trailing newline; strip it if needed.", "C001")


def _fix_shell(plan: Plan, by_line: dict[int, set[str]]) -> None:
    for i in range(len(plan.lines)):
        if "SH001" in by_line.get(i + 1, set()):
            new = re.sub(r'"\$\{?(\w+)\}?"', r'"${\1:?}"', plan.line(i))
            plan.set(i, new, "Guarded rm -rf", "${VAR:?} stops the script if the variable is empty instead of deleting from /.", "SH001")


def offline_fix(path: str, language: str, content: str, focus: list[Issue] | None = None) -> FixResponse:
    report = analyze_file(path, language, content)
    findings = report.issues
    if focus:
        wanted = {(i.line, i.rule) for i in focus}
        wanted_lines = {i.line for i in focus}
        findings = [f for f in findings if (f["line"], f["rule"]) in wanted or (f["line"] in wanted_lines and f["rule"] != "MNT008")]
    by_line: dict[int, set[str]] = {}
    for f in findings:
        by_line.setdefault(f["line"], set()).add(f["rule"])

    plan = Plan(lines=content.split("\n"))
    if language in {"java", "kotlin", "scala", "groovy", "csharp"}:
        _fix_java_like(plan, by_line, language)
    elif language in {"javascript", "typescript", "vue", "svelte", "astro"}:
        _fix_js(plan, by_line)
    elif language == "python":
        unused = {}
        for f in findings:
            if f["rule"] == "MNT011":
                m = re.search(r"`([\w.]+)`", f["message"])
                if m:
                    unused[f["line"]] = m.group(1)
        _fix_python(plan, by_line, content, unused)
    elif language in {"c", "cpp", "objectivec"}:
        _fix_c(plan, by_line)
    elif language == "shell":
        _fix_shell(plan, by_line)
    if language == "html":
        for i in range(len(plan.lines)):
            _fix_html_attrs(plan, i, by_line.get(i + 1, set()))

    fixed = plan.build()
    remaining_issues = [f for f in findings if (f["line"], f["rule"]) not in plan.fixed_keys]
    remaining_issues += [i.model_dump() for i in (focus or []) if i.rule == "AI"]
    remaining = [f"Line {f['line']}: {f['title']}" for f in remaining_issues][:30]
    plan.changes.sort(key=lambda c: c.line)
    if plan.changes:
        summary = (f"Applied {len(plan.changes)} safe fix{'es' if len(plan.changes) != 1 else ''}. "
                   + (f"{len(remaining)} finding{'s still need' if len(remaining) != 1 else ' still needs'} a code change "
                      "that is not safe to automate; connect a language model to fix those too." if remaining else
                      "All selected findings are fixed."))
    else:
        summary = ("No safe automatic fixes apply to these findings. Connect a language model to get a full rewrite, "
                   "or follow the suggestions in the findings list.") if findings else "No findings to fix in this file."
    return FixResponse(path=path, language=language, fixed_code=fixed, summary=summary, changes=plan.changes,
                       remaining=remaining, changed=fixed != content, provider=OFFLINE)


def _valid_rewrite(original: str, fixed: str) -> str | None:
    """Return a reason the model output is unusable, or None if it looks like a complete file."""
    if not fixed.strip():
        return "the model returned no code"
    o, f = original.count("\n") + 1, fixed.count("\n") + 1
    if o > 15 and f < o * 0.6:
        return f"the model returned {f} lines for a {o}-line file (likely truncated)"
    if not _PLACEHOLDER.search(original) and any(_PLACEHOLDER.search(l) for l in fixed.splitlines()):
        return "the model left a placeholder instead of the full code"
    return None


async def fix_code(req: FixRequest, llm: LLMClient) -> FixResponse:
    language = detect_language(req.path, req.language)
    offline = offline_fix(req.path, language, req.content, req.issues or None)
    if not llm.enabled:
        return offline
    if len(req.content) > get_settings().max_context_chars:
        offline.warning = "This file is too large for a full model rewrite, so only safe automatic fixes were applied."
        return offline

    findings = req.issues or [Issue(**f) for f in analyze_file(req.path, language, req.content).issues]
    findings_text = "\n".join(f"- line {i.line}: [{i.severity}] {i.title} — {i.message}" for i in findings[:40]) or "(none listed)"
    prompt = FIX.format(language=language, path=req.path, code=req.content, findings=findings_text,
                        instruction=f"- The developer also asked: {req.instruction.strip()}\n" if req.instruction else "")
    try:
        data = await ask_json(llm, prompt, max_tokens=12000)
        fixed = strip_fences(str(data.get("fixedCode") or "")).rstrip("\n")
        if req.content.endswith("\n"):
            fixed += "\n"
        problem = _valid_rewrite(req.content, fixed)
        if problem:
            raise ValueError(problem)
        changes = [FixChange(line=to_int(c.get("line")), title=str(c.get("title", "Change"))[:160],
                             description=str(c.get("description", "")))
                   for c in data.get("changes", []) if isinstance(c, dict)][:40]
        return FixResponse(path=req.path, language=language, fixed_code=fixed,
                           summary=str(data.get("summary") or f"Fixed {len(changes)} problem(s)."),
                           changes=sorted(changes, key=lambda c: c.line), remaining=[], changed=fixed != req.content,
                           provider=llm.label)
    except Exception as exc:
        offline.warning = fallback_warning(exc)
        return offline
