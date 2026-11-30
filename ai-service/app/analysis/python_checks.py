"""AST-based analysis for Python: accurate functions, complexity, and bug patterns."""
from __future__ import annotations

import ast
import os
from dataclasses import dataclass


@dataclass
class FunctionInfo:
    name: str
    start: int
    end: int
    complexity: int
    max_nesting: int
    params: int

    @property
    def length(self) -> int:
        return self.end - self.start + 1


_NESTING_NODES = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.With, ast.AsyncWith, ast.Try)
if hasattr(ast, "Match"):
    _NESTING_NODES = (*_NESTING_NODES, ast.Match)
if hasattr(ast, "TryStar"):
    _NESTING_NODES = (*_NESTING_NODES, ast.TryStar)
_SCOPE_NODES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)


def _complexity(func: ast.AST) -> tuple[int, int]:
    """McCabe complexity and max nesting depth of one function (nested defs excluded)."""
    complexity, max_depth = 1, 0

    def visit(node: ast.AST, depth: int) -> None:
        nonlocal complexity, max_depth
        for child in ast.iter_child_nodes(node):
            if isinstance(child, _SCOPE_NODES):
                continue
            child_depth = depth
            if isinstance(child, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.IfExp)):
                complexity += 1
            elif isinstance(child, ast.ExceptHandler):
                complexity += 1
            elif isinstance(child, ast.BoolOp):
                complexity += len(child.values) - 1
            elif isinstance(child, ast.comprehension):
                complexity += 1 + len(child.ifs)
            elif hasattr(ast, "match_case") and isinstance(child, ast.match_case):
                complexity += 1
            if isinstance(child, _NESTING_NODES):
                child_depth = depth + 1
                max_depth = max(max_depth, child_depth)
            visit(child, child_depth)

    visit(func, 0)
    return complexity, max_depth


def extract_functions(tree: ast.Module) -> list[FunctionInfo]:
    found: list[FunctionInfo] = []

    def walk(node: ast.AST, prefix: str) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                complexity, nesting = _complexity(child)
                args = child.args
                params = len(args.posonlyargs) + len(args.args) + len(args.kwonlyargs)
                if args.args and args.args[0].arg in ("self", "cls"):
                    params -= 1
                found.append(FunctionInfo(
                    name=f"{prefix}{child.name}", start=child.lineno,
                    end=getattr(child, "end_lineno", child.lineno) or child.lineno,
                    complexity=complexity, max_nesting=nesting, params=params,
                ))
                walk(child, f"{prefix}{child.name}.")
            elif isinstance(child, ast.ClassDef):
                walk(child, f"{prefix}{child.name}.")
            else:
                walk(child, prefix)

    walk(tree, "")
    return found


def _call_name(node: ast.Call) -> str:
    f = node.func
    parts = []
    while isinstance(f, ast.Attribute):
        parts.append(f.attr)
        f = f.value
    if isinstance(f, ast.Name):
        parts.append(f.id)
    return ".".join(reversed(parts))


def _kw(node: ast.Call, name: str):
    for kw in node.keywords:
        if kw.arg == name:
            return kw.value
    return None


def python_issues(tree: ast.Module, path: str, make_issue, is_test: bool) -> list[dict]:
    """Bug and security checks that need real syntax awareness."""
    issues: list[dict] = []
    add = issues.append

    imported: dict[str, int] = {}
    used: set[str] = set()
    print_count = 0

    for node in ast.walk(tree):
        # ---- exception handling
        if isinstance(node, ast.ExceptHandler):
            # `except ImportError: pass` is the standard optional-dependency idiom; leave it alone.
            caught = ast.unparse(node.type) if node.type is not None else ""
            if any(name in caught for name in ("ImportError", "ModuleNotFoundError")):
                continue
            swallowed = len(node.body) == 1 and isinstance(node.body[0], ast.Pass) or (
                len(node.body) == 1 and isinstance(node.body[0], ast.Expr)
                and isinstance(node.body[0].value, ast.Constant) and node.body[0].value.value is Ellipsis
            )
            if node.type is None:
                add(make_issue(path, node.lineno, "high" if swallowed else "medium", "bug", "BUG001",
                               "Bare except clause",
                               "A bare except also catches KeyboardInterrupt and SystemExit"
                               + (" and the error is silently discarded." if swallowed else "."),
                               "Catch the specific exception (e.g. except ValueError:) and log or re-raise it."))
            elif swallowed:
                add(make_issue(path, node.lineno, "high", "bug", "BUG001",
                               "Exception silently swallowed",
                               "The except block does nothing, so failures disappear without a trace.",
                               "Log the exception with logger.exception(...) or let it propagate."))

        # ---- mutable default arguments
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for default in [*node.args.defaults, *[d for d in node.args.kw_defaults if d is not None]]:
                mutable = isinstance(default, (ast.List, ast.Dict, ast.Set)) or (
                    isinstance(default, ast.Call) and _call_name(default) in {"list", "dict", "set"}
                )
                if mutable:
                    add(make_issue(path, default.lineno, "medium", "bug", "BUG004",
                                   "Mutable default argument",
                                   f"The default value in {node.name}() is created once and shared between calls, "
                                   "so mutations leak from one call into the next.",
                                   "Default to None and create the list/dict inside the function."))

        # ---- comparisons
        elif isinstance(node, ast.Compare):
            for op, right in zip(node.ops, node.comparators):
                if isinstance(op, (ast.Eq, ast.NotEq)) and isinstance(right, ast.Constant) and right.value is None:
                    add(make_issue(path, node.lineno, "low", "style", "BUG009",
                                   "Comparison to None with ==",
                                   "== None can be overridden by __eq__ and returns surprising results.",
                                   "Use `is None` / `is not None`."))
                if (isinstance(op, (ast.Is, ast.IsNot)) and isinstance(right, ast.Constant)
                        and right.value is not None and not isinstance(right.value, bool)
                        and right.value is not Ellipsis):
                    add(make_issue(path, node.lineno, "medium", "bug", "BUG010",
                                   "Identity check against a literal",
                                   "`is` compares object identity; equal strings or numbers are not guaranteed "
                                   "to be the same object, so this check is unreliable.",
                                   "Use == for value comparison."))

        # ---- calls
        elif isinstance(node, ast.Call):
            name = _call_name(node)
            if name in {"eval", "exec"}:
                add(make_issue(path, node.lineno, "high", "security", "SEC004",
                               "Dynamic code execution",
                               f"{name}() runs arbitrary strings as Python code.",
                               "Use ast.literal_eval for literals, json.loads for data, or a dispatch dictionary."))
            elif name in {"os.system", "os.popen"} or (
                name.startswith("subprocess.") and isinstance(_kw(node, "shell"), ast.Constant)
                and _kw(node, "shell").value is True
            ):
                add(make_issue(path, node.lineno, "high", "security", "SEC006",
                               "Shell command execution",
                               "Running commands through the shell allows command injection if any part of the "
                               "command comes from input.",
                               "Use subprocess.run([...], shell=False) with an argument list."))
            elif isinstance(_kw(node, "verify"), ast.Constant) and _kw(node, "verify").value is False:
                add(make_issue(path, node.lineno, "high", "security", "SEC008",
                               "TLS certificate checks disabled",
                               "verify=False accepts any certificate, enabling man-in-the-middle attacks.",
                               "Remove verify=False or point verify= at your internal CA bundle."))
            elif name in {"yaml.load"} and _kw(node, "Loader") is None and len(node.args) < 2:
                add(make_issue(path, node.lineno, "medium", "security", "SEC010",
                               "Unsafe YAML load",
                               "yaml.load without a safe Loader can construct arbitrary Python objects.",
                               "Use yaml.safe_load()."))
            elif name in {"pickle.loads", "pickle.load", "cPickle.loads"}:
                add(make_issue(path, node.lineno, "medium", "security", "SEC011",
                               "Untrusted pickle data",
                               "Unpickling data from an untrusted source can execute arbitrary code.",
                               "Use JSON for data exchange, or sign the payload before unpickling."))
            elif name in {"hashlib.md5", "hashlib.sha1"}:
                add(make_issue(path, node.lineno, "medium", "security", "SEC007",
                               "Weak hash algorithm",
                               "MD5 and SHA-1 are broken for security purposes.",
                               "Use hashlib.sha256, or bcrypt/argon2 for passwords."))
            elif name == "print" and not is_test:
                print_count += 1
                if print_count <= 3 and os.path.basename(path) not in {"__main__.py", "manage.py", "setup.py"}:
                    add(make_issue(path, node.lineno, "low", "maintainability", "MNT002",
                                   "Debug output left in code",
                                   "print() bypasses log levels and configuration.",
                                   "Use the logging module (logger = logging.getLogger(__name__))."))

        # ---- loops
        elif isinstance(node, ast.For):
            it = node.iter
            if (isinstance(it, ast.Call) and _call_name(it) == "range" and len(it.args) == 1
                    and isinstance(it.args[0], ast.Call) and _call_name(it.args[0]) == "len"):
                add(make_issue(path, node.lineno, "low", "style", "PERF003",
                               "range(len(...)) loop",
                               "Indexing through range(len(x)) is slower and harder to read than iterating directly.",
                               "Use `for item in items:` or `for i, item in enumerate(items):`."))

        # ---- imports
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name == "*":
                    add(make_issue(path, node.lineno, "low", "style", "MNT010",
                                   "Wildcard import",
                                   f"`from {node.module} import *` hides where names come from.",
                                   "Import the names you use explicitly."))
                else:
                    imported.setdefault(alias.asname or alias.name, node.lineno)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                imported.setdefault(alias.asname or alias.name.split(".")[0], node.lineno)
        elif isinstance(node, ast.Name):
            used.add(node.id)
        elif isinstance(node, ast.Attribute):
            base = node
            while isinstance(base, ast.Attribute):
                base = base.value
            if isinstance(base, ast.Name):
                used.add(base.id)

    # ---- unused imports (skipped for package __init__ files that re-export names)
    if os.path.basename(path) != "__init__.py":
        exported = _dunder_all(tree)
        unused = [(n, ln) for n, ln in imported.items() if n not in used and n not in exported and n != "annotations"]
        for name, line in sorted(unused, key=lambda x: x[1])[:5]:
            add(make_issue(path, line, "low", "maintainability", "MNT011",
                           "Unused import",
                           f"`{name}` is imported but never used.",
                           "Remove the import to keep dependencies honest."))
    return issues


def _dunder_all(tree: ast.Module) -> set[str]:
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "__all__" for t in node.targets):
            if isinstance(node.value, (ast.List, ast.Tuple)):
                return {e.value for e in node.value.elts if isinstance(e, ast.Constant) and isinstance(e.value, str)}
    return set()
