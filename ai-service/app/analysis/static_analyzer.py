"""BugLens static analysis engine.

Produces per-file metrics (lines, comments, functions, cyclomatic complexity,
nesting), rule-based findings, and a project-level quality score. It runs
without any model, so every feature still works offline; when an LLM is
configured, its findings are layered on top of these.
"""
from __future__ import annotations

import ast
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from app.analysis.python_checks import FunctionInfo, extract_functions, python_issues
from app.analysis.rules import REGEX_RULES, find_secret
from app.languages import (
    BRACE_LANGUAGES, CODE_LANGUAGES, DATA_LANGUAGES, END_LANGUAGES, MARKUP_LANGUAGES,
    comment_syntax, detect_language, display_name, is_test_path,
)

SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}
SEVERITY_WEIGHT = {"critical": 10.0, "high": 5.0, "medium": 2.0, "low": 0.5}
LONG_FUNCTION = 60
VERY_LONG_FUNCTION = 120
COMPLEX_FUNCTION = 10
VERY_COMPLEX_FUNCTION = 20
DEEP_NESTING = 4
MANY_PARAMS = 6
LARGE_FILE_LOC = 600
LONG_LINE = 150
MAX_ISSUES = 2000


def make_issue(path, line, severity, category, rule, title, message, suggestion="", end_line=None, source="static"):
    return {
        "path": path, "line": max(1, int(line or 1)), "end_line": end_line, "severity": severity,
        "category": category, "rule": rule, "title": title, "message": message,
        "suggestion": suggestion, "source": source,
    }


@dataclass
class FileReport:
    path: str
    language: str
    total_lines: int = 0
    loc: int = 0
    comment_lines: int = 0
    blank_lines: int = 0
    functions: list[FunctionInfo] = field(default_factory=list)
    issues: list[dict] = field(default_factory=list)

    @property
    def max_complexity(self) -> int:
        return max((f.complexity for f in self.functions), default=0)

    @property
    def is_code(self) -> bool:
        return self.language in CODE_LANGUAGES

    @property
    def issue_weight(self) -> float:
        return sum(SEVERITY_WEIGHT[i["severity"]] for i in self.issues)


# --------------------------------------------------------------------------- lexing helpers
_STRING_RE = re.compile(r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|`(?:\\.|[^`\\])*`')
_INLINE_BLOCK_RE = re.compile(r"/\*.*?\*/")


def strip_code(line: str, language: str) -> str:
    """Remove string literals and comments so braces and keywords can be counted."""
    s = _STRING_RE.sub('""', line)
    s = _INLINE_BLOCK_RE.sub("", s)
    prefixes, _ = comment_syntax(language)
    for p in prefixes:
        idx = s.find(p)
        if idx >= 0:
            s = s[:idx]
    return s


def classify_lines(lines: list[str], language: str) -> list[str]:
    """Label each line as 'code', 'comment', or 'blank'."""
    prefixes, blocks = comment_syntax(language)
    kinds: list[str] = []
    in_block: str | None = None
    for raw in lines:
        s = raw.strip()
        if in_block:
            kinds.append("comment")
            if in_block in s:
                in_block = None
            continue
        if not s:
            kinds.append("blank")
            continue
        if any(s.startswith(p) for p in prefixes):
            kinds.append("comment")
            continue
        opened = False
        for start, end in blocks:
            if s.startswith(start):
                if end not in s[len(start):]:
                    in_block = end
                kinds.append("comment")
                opened = True
                break
        if opened:
            continue
        kinds.append("code")
        code = _STRING_RE.sub('""', s)
        for start, end in blocks:
            if start == "/*" and start in code:
                idx = code.rfind(start)
                if end not in code[idx + len(start):]:
                    in_block = end
    return kinds


# --------------------------------------------------------------------------- brace-language functions
_CONTROL_WORDS = {
    "if", "for", "while", "switch", "catch", "return", "new", "else", "do", "try", "synchronized", "foreach",
    "using", "lock", "fixed", "when", "match", "with", "typeof", "sizeof", "throw", "await", "yield", "case",
    "function", "super", "this", "import", "export", "from", "elif", "assert", "delete", "void", "in", "of",
}
_SIG_PATTERNS: dict[str, list[re.Pattern]] = {
    "go": [re.compile(r"^\s*func\s+(?:\([^)]*\)\s*)?(\w+)\s*(?:\[[^\]]*\])?\s*\(")],
    "rust": [re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:const\s+)?(?:extern\s+\"\w+\"\s+)?fn\s+(\w+)")],
    "kotlin": [re.compile(r"\bfun\s+(?:<[^>]+>\s*)?(?:[\w.]+\.)?(\w+)\s*\(")],
    "swift": [re.compile(r"\bfunc\s+(\w+)\s*(?:<[^>]+>)?\s*\(")],
    "php": [re.compile(r"\bfunction\s+&?(\w+)\s*\(")],
    "javascript": [
        re.compile(r"\bfunction\s*\*?\s*(\w+)\s*\("),
        re.compile(r"\b(\w+)\s*[=:]\s*(?:async\s+)?function\b\s*\*?\s*\w*\s*\("),
        re.compile(r"\b(\w+)\s*[=:]\s*(?:async\s+)?\([^)]*\)\s*(?::\s*[^=]+)?=>\s*\{"),
        re.compile(r"\b(\w+)\s*[=:]\s*(?:async\s+)?\w+\s*=>\s*\{"),
        re.compile(r"^\s*(?:(?:public|private|protected|static|async|readonly|override|get|set)\s+)*(\w+)\s*(?:<[^>]+>)?\s*\("),
    ],
    "generic": [
        re.compile(r"^\s*(?:[\w<>\[\],.?:*&~]+\s+)+?(~?\w+)\s*\("),
    ],
}
_SIG_PATTERNS["typescript"] = _SIG_PATTERNS["javascript"]
_SIG_PATTERNS["astro"] = _SIG_PATTERNS["javascript"]
_SIG_PATTERNS["zig"] = [re.compile(r"\bfn\s+(\w+)\s*\(")]
_SIG_PATTERNS["solidity"] = [re.compile(r"\b(?:function|modifier)\s+(\w+)\s*\("), re.compile(r"\b(constructor)\s*\(")]
_SIG_PATTERNS["scala"] = [re.compile(r"\bdef\s+(\w+)\s*(?:\[[^\]]*\])?\s*\(")]
_SIG_PATTERNS["powershell"] = [re.compile(r"^\s*function\s+([\w-]+)\s*\(")]
_SIG_REMAINDER = re.compile(
    r"^\s*(?:(?:throws\s+[\w.,\s<>]+)|(?::\s*[\w<>\[\]|&,.?\s{}():]+?)|(?:->\s*[\w<>\[\]&:,.\s()]+?)|const|override|noexcept|"
    r"where\s+[\w:\s,<>+]+|async|\s)*\s*(?:=>\s*|=\s*)?\{"
)
_GO_REMAINDER = re.compile(r"^\s*(?:\([^)]*\)|[\w*.\[\]]+)?\s*\{")
_DECISION_RE = re.compile(r"\b(?:if|for|while|case|catch|foreach|when|elif|except)\b|&&|\|\||\s\?\s")
_END_DECISION_RE = re.compile(r"\b(?:if|elsif|elseif|unless|while|until|for|when|case|rescue|catch|cond|and|or)\b|&&|\|\|")


def _matching_paren(text: str, open_idx: int) -> int:
    depth = 0
    for i in range(open_idx, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return i
    return -1


def _brace_functions(lines: list[str], kinds: list[str], language: str) -> list[FunctionInfo]:
    stripped = [strip_code(l, language) if k == "code" else "" for l, k in zip(lines, kinds)]
    patterns = _SIG_PATTERNS.get(language, _SIG_PATTERNS["generic"])
    functions: list[FunctionInfo] = []
    n = len(lines)
    for i in range(n):
        s = stripped[i]
        st = s.strip()
        if not st or st.startswith((".", "}", ")", "@", "#", "*", "?", ":", "+", "-", "=", "&", "|")):
            continue
        first_word = re.match(r"\w+", st)
        if first_word and first_word.group(0) in _CONTROL_WORDS - {"function", "export", "async"}:
            continue
        name = None
        match = None
        for pat in patterns:
            match = pat.search(s)
            if match and match.group(1) not in _CONTROL_WORDS:
                name = match.group(1)
                break
        if not name:
            continue
        # Join the signature with up to 4 following lines to find "(...) {" across line breaks.
        joined = " ".join(stripped[i:i + 5])
        paren = joined.find("(", match.start(1))
        if paren == -1:
            continue
        close = _matching_paren(joined, paren)
        if close == -1:
            continue
        remainder = _GO_REMAINDER if language == "go" else _SIG_REMAINDER
        if not remainder.match(joined[close + 1:]):
            continue
        params_src = re.sub(r"<[^>]*>", "", joined[paren + 1:close]).strip()
        params = 0 if not params_src or params_src == "void" else params_src.count(",") + 1
        # Walk braces from the signature line to the end of the body.
        depth, started, end, max_depth = 0, False, i, 0
        decisions = 0
        for j in range(i, n):
            line = stripped[j]
            if started or j > i:
                decisions += len(_DECISION_RE.findall(line))
            for ch in line:
                if ch == "{":
                    depth += 1
                    started = True
                    max_depth = max(max_depth, depth)
                elif ch == "}":
                    depth -= 1
            if started and depth <= 0:
                end = j
                break
        else:
            end = n - 1
        if not started:
            continue
        functions.append(FunctionInfo(
            name=name, start=i + 1, end=end + 1, complexity=1 + decisions,
            max_nesting=max(0, max_depth - 1), params=params,
        ))
    return functions


# ---- languages whose blocks close with `end` (Ruby, Lua, Elixir, Julia, MATLAB)
_END_SIG = {
    "ruby": re.compile(r"^\s*def\s+(?:self\.)?([\w?!=\[\]]+)"),
    "lua": re.compile(r"^\s*(?:local\s+)?function\s+([\w.:]+)\s*\(|^\s*(?:local\s+)?([\w.]+)\s*=\s*function\s*\("),
    "elixir": re.compile(r"^\s*defp?\s+(\w+[?!]?)"),
    "julia": re.compile(r"^\s*function\s+([\w.!]+)"),
    "matlab": re.compile(r"^\s*function\s+(?:\[?[\w,\s]*\]?\s*=\s*)?(\w+)"),
}
_RUBY_OPEN = re.compile(r"^\s*(?:def|class|module|if|unless|while|until|for|case|begin)\b|=\s*(?:if|case|begin|unless)\b")
_RUBY_DO = re.compile(r"\bdo\b\s*(?:\|[^|]*\|)?\s*$")
_JULIA_OPEN = re.compile(r"^\s*(?:function|if|for|while|begin|let|struct|mutable\s+struct|module|try|quote|macro|abstract\s+type)\b")
_MATLAB_OPEN = re.compile(r"^\s*(?:function|if|for|while|switch|try|parfor)\b")


def _end_delta(line: str, language: str) -> int:
    """Net block depth change of one (comment/string-stripped) line."""
    if language == "lua":
        opens = len(re.findall(r"\b(?:function|then|do)\b", line)) - len(re.findall(r"\belseif\b", line))
    elif language == "ruby":
        opens = (1 if _RUBY_OPEN.search(line) else 0)
        if _RUBY_DO.search(line) and not re.match(r"^\s*(?:while|until|for)\b", line):
            opens += 1
    elif language == "elixir":
        opens = len(re.findall(r"\bdo\b(?!:)", line)) + len(re.findall(r"\bfn\b", line))
    elif language == "julia":
        line = re.sub(r"\[[^\]]*\]", "", line)
        opens = (1 if _JULIA_OPEN.search(line) else 0) + len(re.findall(r"\bdo\b", line))
    else:  # matlab
        line = re.sub(r"\([^()]*\)", "", line)
        opens = 1 if _MATLAB_OPEN.search(line) else 0
    return opens - len(re.findall(r"\bend\b", line))


def _end_functions(lines: list[str], kinds: list[str], language: str) -> list[FunctionInfo]:
    stripped = [strip_code(l, language) if k == "code" else "" for l, k in zip(lines, kinds)]
    sig = _END_SIG[language]
    functions: list[FunctionInfo] = []
    for i, s in enumerate(stripped):
        m = sig.search(s)
        if not m:
            continue
        name = next(g for g in m.groups() if g)
        if language == "elixir" and re.search(r",\s*do:", s):  # one-line `def f(x), do: x`
            functions.append(FunctionInfo(name, i + 1, i + 1, 1 + len(_END_DECISION_RE.findall(s)), 0, 0))
            continue
        depth, max_depth, decisions, end = 0, 0, 0, len(lines) - 1
        for j in range(i, len(lines)):
            if j > i:
                decisions += len(_END_DECISION_RE.findall(stripped[j]))
            depth += _end_delta(stripped[j], language)
            max_depth = max(max_depth, depth)
            if depth <= 0:
                end = j
                break
        params_match = re.search(r"\(([^)]*)\)", s)
        params_src = params_match.group(1).strip() if params_match else ""
        params = 0 if not params_src else params_src.count(",") + 1
        functions.append(FunctionInfo(name, i + 1, end + 1, 1 + decisions, max(0, max_depth - 1), params))
    return functions


def _brace_block_end(stripped: list[str], start: int) -> int:
    depth, started = 0, False
    for j in range(start, len(stripped)):
        for ch in stripped[j]:
            if ch == "{":
                depth += 1
                started = True
            elif ch == "}":
                depth -= 1
        if started and depth <= 0:
            return j
        if not started and j > start + 1:
            return start
    return len(stripped) - 1


def _brace_language_issues(path, lines, kinds, language) -> list[dict]:
    """Checks that need a little structure: empty catch blocks and work inside loops."""
    issues: list[dict] = []
    stripped = [strip_code(l, language) if k == "code" else "" for l, k in zip(lines, kinds)]
    catch_re = re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{\s*$")
    one_line_catch = re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}")
    loop_re = re.compile(r"^\s*(?:for|while)\s*\(")
    for i, s in enumerate(stripped):
        if one_line_catch.search(s):
            issues.append(make_issue(path, i + 1, "high", "bug", "BUG001", "Empty catch block",
                                     "The exception is caught and discarded, hiding the failure.",
                                     "Log the exception or rethrow it wrapped in a domain exception."))
        elif catch_re.search(s):
            j, commented = i + 1, False
            while j < len(lines) and (kinds[j] != "code" or not stripped[j].strip()):
                commented = commented or kinds[j] == "comment"
                j += 1
            if j < len(lines) and stripped[j].strip().startswith("}"):
                issues.append(make_issue(
                    path, i + 1, "medium" if commented else "high", "bug", "BUG001",
                    "Exception ignored" if commented else "Empty catch block",
                    "The catch block only contains a comment, so the error is ignored." if commented
                    else "The exception is caught and discarded, hiding the failure.",
                    "Log the exception or rethrow it wrapped in a domain exception.", end_line=j + 1))
        if loop_re.match(s):
            end = _brace_block_end(stripped, i)
            body = stripped[i + 1:end + 1]
            if language in {"javascript", "typescript"} and any(re.search(r"\bawait\b", b) for b in body):
                issues.append(make_issue(path, i + 1, "low", "performance", "PERF001", "Sequential await in loop",
                                         "Each iteration waits for the previous one, so independent requests run one at a time.",
                                         "If the calls are independent, collect promises and await Promise.all(...).",
                                         end_line=end + 1))
            if language == "java" and any(re.search(r"\b\w+\s*\+=\s*(?:\"|\w+\s*\+\s*\")", b) for b in body):
                issues.append(make_issue(path, i + 1, "low", "performance", "PERF002", "String concatenation in loop",
                                         "Strings are immutable, so += inside a loop copies the whole string each time.",
                                         "Use a StringBuilder and call toString() after the loop.", end_line=end + 1))
    return issues


# --------------------------------------------------------------------------- per-file analysis
def analyze_file(path: str, language: str | None, content: str) -> FileReport:
    language = detect_language(path, language)
    lines = content.splitlines()
    report = FileReport(path=path, language=language, total_lines=len(lines))
    kinds = classify_lines(lines, language)
    report.blank_lines = kinds.count("blank")
    report.comment_lines = kinds.count("comment")
    report.loc = kinds.count("code")
    is_test = is_test_path(path)
    config_file = language in DATA_LANGUAGES or language == "properties"

    # Python: AST gives exact functions and syntax errors.
    if language == "python":
        try:
            tree = ast.parse(content)
            report.functions = extract_functions(tree)
            report.issues.extend(python_issues(tree, path, make_issue, is_test))
        except SyntaxError as exc:
            report.issues.append(make_issue(
                path, exc.lineno or 1, "critical", "bug", "BUG000", "Syntax error",
                f"Python cannot parse this file: {exc.msg}.",
                "Fix the syntax error; the module will fail to import until then."))
    elif language in BRACE_LANGUAGES:
        report.functions = _brace_functions(lines, kinds, language)
        report.issues.extend(_brace_language_issues(path, lines, kinds, language))
    elif language in END_LANGUAGES:
        report.functions = _end_functions(lines, kinds, language)

    # Line rules.
    per_rule: Counter = Counter()
    long_lines: list[int] = []
    for idx, (line, kind) in enumerate(zip(lines, kinds)):
        lineno = idx + 1
        if kind == "blank":
            continue
        if len(line) > LONG_LINE and language in CODE_LANGUAGES and not line.lstrip().startswith(("import", "from", "http")):
            long_lines.append(lineno)
        key = find_secret(line, config_file=config_file) if (kind == "code" or config_file) else None
        if key and per_rule["SEC001"] < 5:
            per_rule["SEC001"] += 1
            report.issues.append(make_issue(
                path, lineno, "medium" if is_test else "critical", "security", "SEC001", "Hardcoded secret",
                f"`{key}` is assigned a literal value that looks like a real credential.",
                "Move it to an environment variable or secret manager and rotate the exposed value."))
        for rule in REGEX_RULES:
            if rule.languages is not None and language not in rule.languages:
                continue
            if rule.code_only and kind != "code":
                continue
            if rule.skip_tests and is_test:
                continue
            if per_rule[rule.id] >= rule.max_per_file:
                continue
            target = line if rule.raw or not rule.code_only else _STRING_RE.sub('""', line)
            if rule.pattern.search(target):
                per_rule[rule.id] += 1
                report.issues.append(make_issue(path, lineno, rule.severity, rule.category, rule.id,
                                                rule.title, rule.message, rule.suggestion))

    if long_lines:
        report.issues.append(make_issue(
            path, long_lines[0], "low", "style", "MNT008", "Long lines",
            f"{len(long_lines)} line(s) exceed {LONG_LINE} characters, which hurts readability and diffs.",
            "Wrap long expressions or extract variables; let the formatter enforce a limit."))

    # Function-level maintainability checks.
    for fn in report.functions:
        if fn.length > LONG_FUNCTION:
            report.issues.append(make_issue(
                path, fn.start, "high" if fn.length > VERY_LONG_FUNCTION else "medium", "maintainability", "MNT003",
                "Long function", f"{fn.name}() is {fn.length} lines long.",
                "Split it into smaller functions that each do one thing.", end_line=fn.end))
        if fn.complexity > COMPLEX_FUNCTION:
            report.issues.append(make_issue(
                path, fn.start, "high" if fn.complexity > VERY_COMPLEX_FUNCTION else "medium", "maintainability",
                "MNT004", "High cyclomatic complexity",
                f"{fn.name}() has a cyclomatic complexity of {fn.complexity}, so it needs at least that many tests "
                "to cover every path.",
                "Use early returns, extract branches into helpers, or replace conditionals with polymorphism or a lookup table.",
                end_line=fn.end))
        if fn.max_nesting > DEEP_NESTING:
            report.issues.append(make_issue(
                path, fn.start, "medium", "maintainability", "MNT005", "Deeply nested code",
                f"{fn.name}() nests control flow {fn.max_nesting} levels deep.",
                "Invert conditions into guard clauses and extract inner loops.", end_line=fn.end))
        if fn.params > MANY_PARAMS:
            report.issues.append(make_issue(
                path, fn.start, "low", "maintainability", "MNT006", "Too many parameters",
                f"{fn.name}() takes {fn.params} parameters.",
                "Group related parameters into an object or record."))

    if report.loc > LARGE_FILE_LOC and report.is_code:
        report.issues.append(make_issue(
            path, 1, "medium", "maintainability", "MNT007", "Large file",
            f"This file has {report.loc} lines of code; large files usually mix several responsibilities.",
            "Split it by responsibility into smaller modules or classes."))

    report.issues.sort(key=lambda i: (i["line"], SEVERITY_ORDER[i["severity"]]))
    return report


# --------------------------------------------------------------------------- scoring
def compute_score(loc: int, issues: list[dict], avg_complexity: float, comment_ratio: float, large_files: int) -> dict:
    """Score = 100 minus bounded penalties.

    The issue penalty uses weighted findings per thousand lines and saturates smoothly
    toward 55 points, so a tiny project with a few findings is not scored like a disaster
    and a huge project cannot hide many findings behind its size.
    """
    kloc = max(loc / 1000.0, 1.0)
    weight = sum(SEVERITY_WEIGHT[i["severity"]] for i in issues)
    density = weight / kloc
    issue_penalty = 55.0 * (1.0 - math.exp(-density / 50.0))
    complexity_penalty = min(20.0, max(0.0, avg_complexity - 4.0) * 2.5)
    doc_penalty = 8.0 if comment_ratio < 0.04 else 4.0 if comment_ratio < 0.10 else 0.0
    size_penalty = min(8.0, large_files * 2.0)
    score = max(0.0, 100.0 - issue_penalty - complexity_penalty - doc_penalty - size_penalty)
    # Quality gate: any critical finding (leaked secret, syntax error) caps the grade at D.
    gate = 0.0
    if any(i["severity"] == "critical" for i in issues) and score > 69.0:
        gate = score - 69.0
        score = 69.0
    return {
        "score": round(score, 1),
        "grade": grade_for(score),
        "breakdown": {
            "issues": round(-issue_penalty, 1),
            "complexity": round(-complexity_penalty, 1),
            "documentation": round(-doc_penalty, 1),
            "fileSize": round(-size_penalty, 1),
            "criticalGate": round(-gate, 1),
        },
    }


def grade_for(score: float) -> str:
    return "A" if score >= 90 else "B" if score >= 80 else "C" if score >= 70 else "D" if score >= 60 else "F"


# --------------------------------------------------------------------------- project analysis
def analyze_project(files: list[tuple[str, str | None, str]]) -> dict:
    """Analyze a whole project. `files` is a list of (path, language_or_None, content)."""
    reports = [analyze_file(path, lang, content) for path, lang, content in files]
    code = [r for r in reports if r.is_code]

    loc = sum(r.loc for r in code)
    comments = sum(r.comment_lines for r in code)
    blanks = sum(r.blank_lines for r in code)
    functions = [f for r in code for f in r.functions]
    avg_complexity = sum(f.complexity for f in functions) / len(functions) if functions else 1.0
    worst = max(((f, r.path) for r in code for f in r.functions), key=lambda x: x[0].complexity, default=None)
    comment_ratio = comments / max(1, loc + comments)
    large_files = sum(1 for r in code if r.loc > LARGE_FILE_LOC)

    issues = [i for r in reports for i in r.issues]
    issues.sort(key=lambda i: (SEVERITY_ORDER[i["severity"]], i["path"], i["line"]))
    issues = issues[:MAX_ISSUES]
    scored = compute_score(loc, issues, avg_complexity, comment_ratio, large_files)

    lang_loc: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in reports:
        if r.language in CODE_LANGUAGES or r.language in MARKUP_LANGUAGES:
            lang_loc[r.language][0] += 1
            lang_loc[r.language][1] += r.loc
    total_lang_loc = sum(v[1] for v in lang_loc.values()) or 1
    languages = sorted(
        ({"name": display_name(k), "key": k, "files": v[0], "loc": v[1],
          "percent": round(v[1] * 100.0 / total_lang_loc, 1)} for k, v in lang_loc.items() if v[1] > 0),
        key=lambda x: -x["loc"],
    )

    hotspots = sorted(
        ({"path": r.path, "language": r.language, "issues": len(r.issues), "loc": r.loc,
          "complexity": r.max_complexity,
          "score": round(r.issue_weight + max(0, r.max_complexity - COMPLEX_FUNCTION) + r.loc / 250.0, 1)}
         for r in code if r.issues or r.max_complexity > COMPLEX_FUNCTION),
        key=lambda h: -h["score"],
    )[:8]

    severity_counts = Counter(i["severity"] for i in issues)
    category_counts = Counter(i["category"] for i in issues)
    return {
        "quality_score": scored["score"],
        "grade": scored["grade"],
        "score_breakdown": scored["breakdown"],
        "metrics": {
            "files": len(reports),
            "code_files": len(code),
            "loc": loc,
            "comment_lines": comments,
            "blank_lines": blanks,
            "functions": len(functions),
            "avg_complexity": round(avg_complexity, 2),
            "max_complexity": worst[0].complexity if worst else 0,
            "max_complexity_at": f"{worst[1]}:{worst[0].start} ({worst[0].name})" if worst else None,
            "comment_ratio": round(comment_ratio, 3),
            "large_files": large_files,
        },
        "languages": languages,
        "severity_counts": {s: severity_counts.get(s, 0) for s in SEVERITY_ORDER},
        "category_counts": dict(category_counts),
        "hotspots": hotspots,
        "issues": issues,
        "reports": reports,
    }


def template_summary(result: dict) -> str:
    """Plain-language project summary used when no model is configured."""
    m = result["metrics"]
    langs = ", ".join(l["name"] for l in result["languages"][:3]) or "no recognised languages"
    sev = result["severity_counts"]
    serious = sev.get("critical", 0) + sev.get("high", 0)
    parts = [
        f"Scanned {m['files']} files ({m['loc']:,} lines of code) written mostly in {langs}.",
        f"The project scores {result['quality_score']}/100 (grade {result['grade']}).",
    ]
    if serious:
        top_cat = Counter(i["category"] for i in result["issues"] if i["severity"] in ("critical", "high")).most_common(1)
        parts.append(
            f"There are {sev.get('critical', 0)} critical and {sev.get('high', 0)} high-severity findings, "
            f"mostly {top_cat[0][0]} issues — fix these first." if top_cat else ""
        )
    else:
        parts.append("No critical or high-severity findings were detected.")
    if result["hotspots"]:
        parts.append(f"The riskiest file is {result['hotspots'][0]['path']}.")
    if m["comment_ratio"] < 0.05:
        parts.append("Comments are sparse; generating docs for the core modules would help new contributors.")
    return " ".join(p for p in parts if p)
