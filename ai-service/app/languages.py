"""Language detection, comment syntax and capability tables.

Support levels
--------------
* full     – function extraction, complexity, language-specific bug/security rules, offline tests
* standard – function extraction, complexity, language-specific rules
* basic    – line metrics, secrets, TODOs, long lines (model-backed features still work)
"""
from __future__ import annotations

import os

EXTENSION_LANGUAGES: dict[str, str] = {
    # JVM
    ".java": "java", ".kt": "kotlin", ".kts": "kotlin", ".scala": "scala", ".sc": "scala", ".groovy": "groovy",
    ".gradle": "groovy", ".clj": "clojure", ".cljs": "clojure", ".cljc": "clojure", ".edn": "clojure",
    # Python & data
    ".py": "python", ".pyw": "python", ".pyi": "python", ".ipynb": "python", ".r": "r", ".rmd": "r",
    ".jl": "julia", ".m": "matlab",
    # Web
    ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".tsx": "typescript", ".mts": "typescript", ".cts": "typescript",
    ".vue": "vue", ".svelte": "svelte", ".astro": "astro",
    ".html": "html", ".htm": "html", ".css": "css", ".scss": "scss", ".sass": "scss", ".less": "css",
    ".php": "php", ".phtml": "php", ".coffee": "coffeescript", ".elm": "elm", ".graphql": "graphql", ".gql": "graphql",
    # Systems
    ".c": "c", ".h": "c", ".cpp": "cpp", ".cc": "cpp", ".cxx": "cpp", ".hpp": "cpp", ".hh": "cpp", ".ino": "cpp",
    ".cs": "csharp", ".fs": "fsharp", ".fsx": "fsharp", ".vb": "vbnet",
    ".go": "go", ".rs": "rust", ".zig": "zig", ".nim": "nim", ".d": "d", ".v": "verilog", ".sv": "verilog",
    ".vhd": "vhdl", ".vhdl": "vhdl", ".asm": "assembly", ".s": "assembly", ".mm": "objectivec",
    ".f90": "fortran", ".f95": "fortran", ".f": "fortran", ".pas": "pascal", ".cob": "cobol", ".cbl": "cobol",
    # Mobile
    ".swift": "swift", ".dart": "dart",
    # Scripting
    ".rb": "ruby", ".rake": "ruby", ".lua": "lua", ".pl": "perl", ".pm": "perl", ".tcl": "tcl",
    ".sh": "shell", ".bash": "shell", ".zsh": "shell", ".fish": "shell", ".ps1": "powershell", ".psm1": "powershell",
    ".bat": "batch", ".cmd": "batch",
    # Functional
    ".hs": "haskell", ".lhs": "haskell", ".ml": "ocaml", ".mli": "ocaml", ".ex": "elixir", ".exs": "elixir",
    ".erl": "erlang", ".hrl": "erlang", ".lisp": "lisp", ".el": "lisp", ".scm": "lisp", ".rkt": "lisp",
    # Smart contracts / infra / data
    ".sol": "solidity", ".sql": "sql", ".prisma": "prisma", ".proto": "protobuf", ".tf": "terraform",
    ".hcl": "terraform", ".json": "json", ".yml": "yaml", ".yaml": "yaml", ".xml": "xml",
    ".properties": "properties", ".toml": "toml", ".ini": "ini", ".cfg": "ini", ".env": "properties",
    ".md": "markdown", ".tex": "latex",
}

FILENAME_LANGUAGES: dict[str, str] = {
    "dockerfile": "dockerfile", "containerfile": "dockerfile", "makefile": "makefile", "cmakelists.txt": "cmake",
    "jenkinsfile": "groovy", "gemfile": "ruby", "rakefile": "ruby", "vagrantfile": "ruby", "procfile": "yaml",
    ".env": "properties", ".env.local": "properties", ".env.example": "properties",
}

LEVEL: dict[str, str] = {}
for _lang in ("java", "python", "javascript", "typescript", "go", "csharp", "kotlin", "rust"):
    LEVEL[_lang] = "full"
for _lang in ("c", "cpp", "php", "ruby", "swift", "dart", "scala", "groovy", "lua", "elixir", "julia", "solidity",
              "shell", "powershell", "sql", "vue", "svelte", "zig", "objectivec", "perl", "r", "fsharp", "vbnet",
              "dockerfile", "terraform", "html", "css", "scss"):
    LEVEL.setdefault(_lang, "standard")

# Programming languages: counted in LOC, complexity and the quality score.
CODE_LANGUAGES = {
    "java", "kotlin", "scala", "groovy", "clojure", "python", "r", "julia", "matlab", "javascript", "typescript",
    "vue", "svelte", "astro", "php", "coffeescript", "elm", "c", "cpp", "csharp", "fsharp", "vbnet", "go", "rust",
    "zig", "nim", "d", "verilog", "vhdl", "assembly", "objectivec", "fortran", "pascal", "cobol", "swift", "dart",
    "ruby", "lua", "perl", "tcl", "shell", "powershell", "batch", "haskell", "ocaml", "elixir", "erlang", "lisp",
    "solidity", "sql",
}
# Markup/styling/infra: shown in the language breakdown, scanned by rules, not scored for complexity.
MARKUP_LANGUAGES = {"html", "css", "scss", "dockerfile", "makefile", "cmake", "terraform", "graphql", "prisma",
                    "protobuf", "latex"}
# Config/data: scanned for secrets and misconfiguration only.
DATA_LANGUAGES = {"json", "yaml", "xml", "properties", "toml", "ini", "markdown"}

# Function bodies delimited by { } — handled by the brace extractor.
BRACE_LANGUAGES = {
    "java", "kotlin", "scala", "groovy", "javascript", "typescript", "go", "rust", "c", "cpp", "csharp", "php",
    "swift", "dart", "zig", "solidity", "objectivec", "d", "astro", "powershell",
}
# Function bodies closed by the keyword `end` — handled by the end-block extractor.
END_LANGUAGES = {"ruby", "lua", "elixir", "julia", "matlab"}

_C_STYLE = (["//"], [("/*", "*/")])
_HASH = (["#"], [])
COMMENT_SYNTAX: dict[str, tuple[list[str], list[tuple[str, str]]]] = {
    "python": (["#"], [('"""', '"""'), ("'''", "'''")]),
    "ruby": (["#"], [("=begin", "=end")]),
    "shell": _HASH, "yaml": _HASH, "toml": _HASH, "dockerfile": _HASH, "makefile": _HASH, "cmake": _HASH,
    "r": _HASH, "perl": (["#"], [("=pod", "=cut")]), "tcl": _HASH, "nim": (["#"], [("#[", "]#")]),
    "elixir": (["#"], []), "julia": (["#"], [("#=", "=#")]), "terraform": (["#", "//"], [("/*", "*/")]),
    "powershell": (["#"], [("<#", "#>")]), "batch": (["REM ", "rem ", "::"], []),
    "ini": ([";", "#"], []), "properties": (["#", "!"], []), "graphql": _HASH,
    "sql": (["--"], [("/*", "*/")]), "lua": (["--"], [("--[[", "]]")]), "haskell": (["--"], [("{-", "-}")]),
    "elm": (["--"], [("{-", "-}")]), "vhdl": (["--"], []), "ada": (["--"], []),
    "erlang": (["%"], []), "matlab": (["%"], [("%{", "%}")]), "latex": (["%"], []),
    "lisp": ([";"], [("#|", "|#")]), "clojure": ([";"], []), "assembly": ([";", "#"], []),
    "fortran": (["!"], []), "vbnet": (["'"], []), "cobol": (["*>"], []),
    "ocaml": ([], [("(*", "*)")]), "fsharp": (["//"], [("(*", "*)")]), "pascal": (["//"], [("{", "}"), ("(*", "*)")]),
    "php": (["//", "#"], [("/*", "*/")]),
    "html": ([], [("<!--", "-->")]), "xml": ([], [("<!--", "-->")]), "markdown": ([], [("<!--", "-->")]),
    "vue": (["//"], [("/*", "*/"), ("<!--", "-->")]), "svelte": (["//"], [("/*", "*/"), ("<!--", "-->")]),
    "astro": (["//"], [("/*", "*/"), ("<!--", "-->")]), "coffeescript": (["#"], [("###", "###")]),
    "css": ([], [("/*", "*/")]), "scss": (["//"], [("/*", "*/")]),
    "json": ([], []),
}

DISPLAY_NAMES = {
    "javascript": "JavaScript", "typescript": "TypeScript", "csharp": "C#", "cpp": "C++", "php": "PHP",
    "html": "HTML", "css": "CSS", "scss": "SCSS", "sql": "SQL", "json": "JSON", "yaml": "YAML", "xml": "XML",
    "toml": "TOML", "ini": "INI", "fsharp": "F#", "vbnet": "VB.NET", "objectivec": "Objective-C", "r": "R",
    "matlab": "MATLAB", "powershell": "PowerShell", "graphql": "GraphQL", "coffeescript": "CoffeeScript",
    "vhdl": "VHDL", "cmake": "CMake", "latex": "LaTeX", "ocaml": "OCaml", "d": "D",
}

DEFAULT_TEST_FRAMEWORK = {
    "java": "JUnit 5 + Mockito", "kotlin": "JUnit 5", "python": "pytest", "javascript": "Jest",
    "typescript": "Jest", "go": "testing", "rust": "cargo test", "csharp": "xUnit", "php": "PHPUnit",
    "ruby": "RSpec", "swift": "XCTest", "dart": "package:test", "c": "Unity", "cpp": "GoogleTest",
    "scala": "ScalaTest", "elixir": "ExUnit", "lua": "busted", "julia": "Test", "r": "testthat",
    "haskell": "Hspec", "solidity": "Foundry", "perl": "Test::More", "fsharp": "xUnit", "groovy": "Spock",
}


def detect_language(path: str, hint: str | None = None) -> str:
    if hint:
        return hint.lower()
    name = os.path.basename(path).lower()
    if name in FILENAME_LANGUAGES:
        return FILENAME_LANGUAGES[name]
    _, ext = os.path.splitext(name)
    return EXTENSION_LANGUAGES.get(ext, "text")


def comment_syntax(language: str) -> tuple[list[str], list[tuple[str, str]]]:
    return COMMENT_SYNTAX.get(language, _C_STYLE)


def display_name(language: str) -> str:
    return DISPLAY_NAMES.get(language, language.capitalize())


def support_level(language: str) -> str:
    return LEVEL.get(language, "basic")


def is_test_path(path: str) -> bool:
    p = path.replace("\\", "/").lower()
    base = os.path.basename(p)
    return (
        "/test/" in p or "/tests/" in p or "/__tests__/" in p or "/spec/" in p or p.startswith(("test/", "tests/", "spec/"))
        or base.startswith("test_") or base.endswith(("_test.py", "_test.go", "test.java", "tests.java", "_spec.rb",
                                                       "tests.cs", "test.kt", "_test.exs"))
        or ".test." in base or ".spec." in base
    )
