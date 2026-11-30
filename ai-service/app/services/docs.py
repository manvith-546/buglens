"""Documentation generator: per-file API docs and project READMEs."""
from __future__ import annotations

import ast
import json
import os
import re
from collections import Counter

from app.analysis.static_analyzer import analyze_file
from app.config import get_settings
from app.json_utils import strip_fences
from app.languages import CODE_LANGUAGES, detect_language, display_name
from app.llm import LLMClient
from app.prompts import DOCS_FILE, DOCS_PROJECT, SYSTEM
from app.schemas import DocsRequest, DocsResponse, SourceFile
from app.services.common import fallback_warning, format_files, numbered

OFFLINE = "Offline engine (code outline)"


# ------------------------------------------------------------------ file docs
def _first_line(doc: str | None) -> str:
    return (doc or "").strip().splitlines()[0] if doc and doc.strip() else ""


def _python_outline(content: str) -> tuple[str, list[dict]]:
    tree = ast.parse(content)
    items = []
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and not node.name.startswith("_"):
            items.append({"name": node.name, "kind": "function", "line": node.lineno,
                          "signature": f"{'async ' if isinstance(node, ast.AsyncFunctionDef) else ''}def {node.name}({ast.unparse(node.args)})"
                                       + (f" -> {ast.unparse(node.returns)}" if node.returns else ""),
                          "doc": ast.get_docstring(node) or ""})
        elif isinstance(node, ast.ClassDef):
            bases = ", ".join(ast.unparse(b) for b in node.bases)
            items.append({"name": node.name, "kind": "class", "line": node.lineno,
                          "signature": f"class {node.name}({bases})" if bases else f"class {node.name}",
                          "doc": ast.get_docstring(node) or ""})
            for m in node.body:
                if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef)) and (not m.name.startswith("_") or m.name == "__init__"):
                    items.append({"name": f"{node.name}.{m.name}", "kind": "method", "line": m.lineno,
                                  "signature": f"def {m.name}({ast.unparse(m.args)})"
                                               + (f" -> {ast.unparse(m.returns)}" if m.returns else ""),
                                  "doc": ast.get_docstring(m) or ""})
    return ast.get_docstring(tree) or "", items


def _regex_outline(content: str, language: str) -> list[dict]:
    patterns = [
        ("class", re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:public\s+|abstract\s+|final\s+)*(?:class|interface|enum|record)\s+(\w+)[^{]*", re.M)),
        ("function", re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\([^)]*\)", re.M)),
        ("function", re.compile(r"^\s*export\s+const\s+(\w+)\s*=\s*(?:async\s+)?\([^)]*\)\s*=>", re.M)),
        ("method", re.compile(r"^\s*public\s+(?:static\s+)?(?:<[^>]+>\s+)?[\w<>\[\],.? ]+\s+(\w+)\s*\([^)]*\)", re.M)),
        ("function", re.compile(r"^\s*func\s+(?:\([^)]*\)\s*)?(\w+)\s*\([^)]*\)[^{]*", re.M)),
    ]
    items = []
    for kind, pat in patterns:
        for m in pat.finditer(content):
            before = content[: m.start()]
            doc = ""
            tail = re.sub(r"(\s*@\w+(\([^)]*\))?)+\s*$", "", before).rstrip()  # skip annotations
            start = tail.rfind("/**")
            if start != -1 and tail.endswith("*/"):
                doc = re.sub(r"^\s*\*\s?", "", tail[start + 3:-2], flags=re.M).strip()
            items.append({"name": m.group(1), "kind": kind, "line": before.count("\n") + 1,
                          "signature": " ".join(m.group(0).split()), "doc": doc})
    items.sort(key=lambda i: i["line"])
    seen, unique = set(), []
    for i in items:
        if (i["name"], i["line"]) not in seen:
            seen.add((i["name"], i["line"]))
            unique.append(i)
    return unique


def offline_file_docs(path: str, language: str, content: str) -> str:
    report = analyze_file(path, language, content)
    module_doc, items = "", []
    try:
        if language == "python":
            module_doc, items = _python_outline(content)
        else:
            items = _regex_outline(content, language)
    except SyntaxError:
        items = _regex_outline(content, language)

    name = os.path.basename(path)
    lines = [f"# {name}", ""]
    lines.append(_first_line(module_doc) or
                 f"`{path}` is a {display_name(language)} module with {report.loc} lines of code and "
                 f"{len(report.functions)} function(s).")
    lines += ["", "## At a glance", "",
              "| Metric | Value |", "| --- | --- |",
              f"| Language | {display_name(language)} |",
              f"| Lines of code | {report.loc} |",
              f"| Functions | {len(report.functions)} |",
              f"| Highest complexity | {report.max_complexity} |",
              f"| Open findings | {len(report.issues)} |", ""]
    if items:
        lines += ["## Public API", "", "| Name | Kind | Line | Summary |", "| --- | --- | --- | --- |"]
        for i in items:
            lines.append(f"| `{i['name']}` | {i['kind']} | {i['line']} | {_first_line(i['doc']) or '—'} |")
        lines.append("")
        for i in items:
            lines += [f"### `{i['name']}`", "", f"```{language}", i["signature"], "```", ""]
            if i["doc"]:
                lines += [i["doc"], ""]
            else:
                lines += ["_No docstring yet. Describe what it does, its parameters, return value, and errors._", ""]
    if report.issues:
        lines += ["## Known issues", ""]
        for issue in report.issues[:8]:
            lines.append(f"- **Line {issue['line']}: {issue['title']}** ({issue['severity']}) — {issue['message']}")
        lines.append("")
    lines += ["---", "_Outline generated offline by BugLens. Connect a language model for narrative documentation._"]
    return "\n".join(lines)


# ------------------------------------------------------------------ project README
def _detect_stack(files: list[SourceFile], tree: list[str]) -> list[str]:
    stack = []
    by_name = {os.path.basename(f.path).lower(): f.content for f in files}
    paths = [p.lower() for p in tree] or [f.path.lower() for f in files]
    pom = by_name.get("pom.xml", "")
    if pom:
        stack.append("Java with Maven" + (" and Spring Boot" if "spring-boot" in pom else ""))
    if any(p.endswith("build.gradle") or p.endswith("build.gradle.kts") for p in paths):
        stack.append("Gradle build")
    pkg = by_name.get("package.json")
    if pkg:
        try:
            deps = {**json.loads(pkg).get("dependencies", {}), **json.loads(pkg).get("devDependencies", {})}
        except json.JSONDecodeError:
            deps = {}
        for dep, label in (("next", "Next.js"), ("react", "React"), ("vue", "Vue"), ("svelte", "Svelte"),
                           ("@angular/core", "Angular"), ("express", "Express"), ("vite", "Vite"),
                           ("typescript", "TypeScript"), ("tailwindcss", "Tailwind CSS"), ("jest", "Jest")):
            if dep in deps:
                stack.append(label)
    reqs = (by_name.get("requirements.txt", "") + by_name.get("pyproject.toml", "")).lower()
    for dep, label in (("fastapi", "FastAPI"), ("flask", "Flask"), ("django", "Django"), ("pandas", "pandas"),
                       ("torch", "PyTorch"), ("pytest", "pytest")):
        if dep in reqs:
            stack.append(label)
    if any(p.endswith("go.mod") for p in paths):
        stack.append("Go modules")
    if any(os.path.basename(p) == "dockerfile" or "docker-compose" in p for p in paths):
        stack.append("Docker")
    return stack


def _tree_text(paths: list[str], depth: int = 2, limit: int = 40) -> str:
    entries: set[str] = set()
    for p in paths:
        parts = p.replace("\\", "/").split("/")
        for d in range(1, min(depth, len(parts)) + 1):
            entries.add("/".join(parts[:d]) + ("/" if d < len(parts) else ""))
    rows = sorted(entries)[:limit]
    return "\n".join(("  " * (r.rstrip("/").count("/"))) + r.rstrip("/").split("/")[-1] + ("/" if r.endswith("/") else "")
                     for r in rows)


def offline_project_docs(req: DocsRequest) -> str:
    paths = req.tree or [f.path for f in req.files]
    langs = Counter(detect_language(p) for p in paths)
    code_langs = [display_name(l) for l, _ in langs.most_common() if l in CODE_LANGUAGES][:5]
    stack = _detect_stack(req.files, paths)
    lower = [p.lower() for p in paths]
    out = [f"# {req.project_name}", "",
           f"{req.project_name} is a {', '.join(code_langs) or 'software'} project with {len(paths)} files.", "",
           "## Tech stack", ""]
    out += [f"- {s}" for s in (stack or code_langs or ["Not detected"])]
    out += ["", "## Project structure", "", "```", _tree_text(paths), "```", "", "## Getting started", ""]
    if any(p.endswith("pom.xml") for p in lower):
        out += ["### Backend (Maven)", "", "```bash", "mvn clean install", "mvn spring-boot:run" if "Spring Boot" in " ".join(stack)
                else "mvn exec:java", "```", ""]
    if any(p.endswith("package.json") for p in lower):
        out += ["### JavaScript", "", "```bash", "npm install", "npm run dev", "```", ""]
    if any(p.endswith(("requirements.txt", "pyproject.toml")) for p in lower):
        out += ["### Python", "", "```bash", "python -m venv .venv", "source .venv/bin/activate",
                "pip install -r requirements.txt", "```", ""]
    if any("docker-compose" in p for p in lower):
        out += ["### Docker", "", "```bash", "docker compose up --build", "```", ""]
    if any(p.endswith(".env.example") for p in lower):
        out += ["## Configuration", "", "Copy `.env.example` to `.env` and fill in the values.", ""]
    tests = [p for p in paths if "test" in p.lower()]
    out += ["## Testing", "", f"{len(tests)} test file(s) detected." if tests else
            "No tests detected yet — use BugLens's test generator to scaffold them.", "",
            "## Contributing", "", "1. Create a feature branch", "2. Commit with clear messages",
            "3. Open a pull request with a description of the change", "", "---",
            "_README drafted offline by BugLens from the project structure. Connect a language model for a richer write-up._"]
    return "\n".join(out)


# ------------------------------------------------------------------ entry point
async def generate_docs(req: DocsRequest, llm: LLMClient) -> DocsResponse:
    settings = get_settings()
    if req.scope == "project":
        title = f"README — {req.project_name}"
        offline = offline_project_docs(req)
        if not llm.enabled:
            return DocsResponse(title=title, markdown=offline, provider=OFFLINE)
        prompt = DOCS_PROJECT.format(project_name=req.project_name, tree="\n".join(req.tree[:400]) or "(not provided)",
                                     files=format_files(req.files, settings.max_context_chars - 8000))
    else:
        path = req.path or "file"
        language = detect_language(path, req.language)
        title = os.path.basename(path)
        offline = offline_file_docs(path, language, req.content or "")
        if not llm.enabled:
            return DocsResponse(title=title, markdown=offline, provider=OFFLINE)
        prompt = DOCS_FILE.format(language=language, path=path, code=numbered(req.content or ""))
    try:
        text = strip_fences((await llm.complete(SYSTEM, prompt, max_tokens=6000)).strip())
        if not text:
            raise ValueError("Empty documentation")
        return DocsResponse(title=title, markdown=text, provider=llm.label)
    except Exception as exc:
        return DocsResponse(title=title, markdown=offline, provider=OFFLINE, warning=fallback_warning(exc))
