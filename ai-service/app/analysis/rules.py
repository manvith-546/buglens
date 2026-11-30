"""Line-level rules for the static analyzer.

Each rule is a regular expression plus metadata. Rules are intentionally
conservative: a false positive costs a developer's trust faster than a miss.
Python gets additional AST-based checks in `python_checks.py`.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

JS = {"javascript", "typescript", "vue", "svelte"}
JVM = {"java", "kotlin", "scala", "groovy"}
CODE_WITH_SQL = JS | JVM | {"python", "php", "csharp", "go", "ruby"}


@dataclass(frozen=True)
class Rule:
    id: str
    title: str
    severity: str  # critical | high | medium | low
    category: str  # bug | security | performance | maintainability | style
    pattern: re.Pattern
    message: str
    suggestion: str
    languages: frozenset[str] | None = None  # None = every language
    code_only: bool = True  # skip comment lines
    skip_tests: bool = False
    max_per_file: int = 5
    raw: bool = False  # match against the raw line (string contents visible) instead of the string-stripped line


def _r(pattern: str, flags: int = 0) -> re.Pattern:
    return re.compile(pattern, flags)


REGEX_RULES: list[Rule] = [
    # ---------------------------------------------------------------- security
    Rule(
        "SEC002", "Leaked credential", "critical", "security",
        _r(r"\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36,}\b|-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"
           r"|\bsk-[A-Za-z0-9]{32,}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}\b"),
        "A cloud access key, token, or private key is committed to source control.",
        "Revoke the credential now, remove it from git history, and load it from a secret manager or environment variable.",
        None, code_only=False,
    ),
    Rule(
        "SEC003", "SQL built from string concatenation", "high", "security",
        _r(r'''"\s*(?:select\b[^"]*\bfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)\b[^"]*"\s*\+'''
           r"""|'\s*(?:select\b[^']*\bfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)\b[^']*'\s*\+"""
           r"""|\bf["'](?:select\b|insert\s+into|update\s+\w+\s+set|delete\s+from)[^"']*\{"""
           r'''|"(?:select\b[^"]*\bfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)[^"]*"\s*(?:%\s*[\w(]|\.format\()'''
           r"""|'(?:select\b[^']*\bfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)[^']*'\s*(?:%\s*[\w(]|\.format\()"""
           r"""|`\s*(?:select\b[^`]*\bfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)[^`]*\$\{""", re.IGNORECASE),
        "User-controlled values concatenated into SQL make the query injectable.",
        "Use parameterized queries (PreparedStatement, JPA named parameters, cursor.execute(sql, params), or query builders).",
        frozenset(CODE_WITH_SQL),
    ),
    Rule(
        "SEC004", "Dynamic code execution", "high", "security",
        _r(r"(?<![\w.])eval\s*\(|\bnew\s+Function\s*\("),
        "eval() and new Function() execute arbitrary strings as code.",
        "Parse the data explicitly (JSON.parse, a lookup table, or a dedicated expression parser).",
        frozenset(JS | {"php"}),
    ),
    Rule(
        "SEC005", "Unescaped HTML injection", "medium", "security",
        _r(r"\.innerHTML\s*=(?!=)|\.outerHTML\s*=(?!=)|dangerouslySetInnerHTML|document\.write\s*\(|v-html\s*="),
        "Writing raw HTML from variables opens the page to cross-site scripting (XSS).",
        "Render text with textContent / JSX expressions, or sanitize with DOMPurify before inserting HTML.",
        frozenset(JS | {"html"}),
    ),
    Rule(
        "SEC006", "Shell command built from input", "high", "security",
        _r(r"""\bexec(?:Sync)?\s*\(\s*(?:`[^`]*\$\{|["'][^"']*["']\s*\+)|Runtime\.getRuntime\(\)\.exec\(\s*[^")]*\+"""),
        "Interpolating values into a shell command allows command injection.",
        "Use execFile/spawn (or ProcessBuilder) with an argument array, and validate inputs against an allow-list.",
        frozenset(JS | JVM),
    ),
    Rule(
        "SEC007", "Weak hash algorithm", "medium", "security",
        _r(r"""(?i)MessageDigest\.getInstance\(\s*"(?:MD5|SHA-?1)"\s*\)|createHash\(\s*["'](?:md5|sha1)["']\s*\)|DigestUtils\.(?:md5|sha1)"""),
        "MD5 and SHA-1 are broken for security purposes such as password hashing or signatures.",
        "Use SHA-256 for integrity checks and bcrypt, scrypt, or Argon2 for passwords.",
        frozenset(JS | JVM),
    ),
    Rule(
        "SEC008", "TLS certificate checks disabled", "high", "security",
        _r(r"rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0|InsecureSkipVerify\s*:\s*true|"
           r"TrustAllCerts|ALLOW_ALL_HOSTNAME_VERIFIER|NoopHostnameVerifier"),
        "Disabling certificate validation makes connections vulnerable to man-in-the-middle attacks.",
        "Keep verification on; add the internal CA to the trust store instead of trusting everything.",
        frozenset(JS | JVM | {"go"}),
    ),
    Rule(
        "SEC009", "CORS open to every origin", "low", "security",
        _r(r"""@CrossOrigin\(\s*(?:origins\s*=\s*)?"\*"|Access-Control-Allow-Origin["']?\s*[,:]\s*["']\*|origin\s*:\s*["']\*["']|allowedOrigins\(\s*"\*"\s*\)"""),
        "Any website can call this API from a browser.",
        "List the exact front-end origins that should have access.",
        frozenset(JS | JVM | {"python"}),
    ),
    # --------------------------------------------------------------------- bugs
    Rule(
        "BUG002", "String compared with ==", "medium", "bug",
        _r(r"""(?:"[^"]*"\s*[!=]=(?!=)|[!=]=\s*"[^"]*")"""),
        "In Java, == on strings compares object references, not text, so equal strings can compare false.",
        'Use "literal".equals(value) or Objects.equals(a, b).',
        frozenset({"java"}),
    ),
    Rule(
        "BUG003", "Loose equality", "low", "bug",
        _r(r"(?<![=!<>])==(?!=)(?!\s*null\b)|!=(?!=)(?!\s*null\b)"),
        "== and != coerce types ('' == 0 is true), which hides bugs.",
        "Use === and !== for comparisons.",
        frozenset(JS), max_per_file=3,
    ),
    Rule(
        "BUG005", "Catching Throwable", "medium", "bug",
        _r(r"catch\s*\(\s*(?:final\s+)?Throwable\b"),
        "Catching Throwable also swallows Errors such as OutOfMemoryError that the JVM cannot recover from.",
        "Catch the specific exceptions you can handle, or at most Exception.",
        frozenset({"java"}),
    ),
    Rule(
        "BUG006", "Async callback in forEach", "medium", "bug",
        _r(r"\.forEach\(\s*async\b"),
        "forEach does not wait for async callbacks, so errors are lost and work finishes out of order.",
        "Use for...of with await, or await Promise.all(items.map(async ...)).",
        frozenset(JS),
    ),
    Rule(
        "BUG007", "parseInt without radix", "low", "bug",
        _r(r"\bparseInt\(\s*[^,()]+\)"),
        "parseInt without a radix can misread strings with leading zeros or 0x prefixes.",
        "Pass the radix explicitly: parseInt(value, 10), or use Number(value).",
        frozenset(JS), max_per_file=3,
    ),
    Rule(
        "BUG008", "Resource opened outside try-with-resources", "medium", "bug",
        _r(r"^(?!\s*try\s*\().*\bnew\s+(?:FileInputStream|FileOutputStream|FileReader|FileWriter|BufferedReader|BufferedWriter)\s*\("),
        "Streams opened outside try-with-resources leak file handles when an exception is thrown.",
        "Open the stream in try (var in = new FileInputStream(f)) { ... } so it is always closed.",
        frozenset({"java"}),
    ),
    # ------------------------------------------------------------ maintainability
    Rule(
        "MNT001", "Unresolved TODO", "low", "maintainability",
        _r(r"\b(?:TODO|FIXME|HACK|XXX)\b"),
        "A TODO/FIXME marker points at known unfinished or fragile code.",
        "Resolve it or move it into the issue tracker with an owner.",
        None, code_only=False,
    ),
    Rule(
        "MNT002", "Debug output left in code", "low", "maintainability",
        _r(r"\bconsole\.(?:log|debug|trace)\s*\(|System\.(?:out|err)\.print(?:ln|f)?\s*\(|\.printStackTrace\(\s*\)"),
        "Debug printing bypasses log levels and leaks internal details in production.",
        "Use a logger (SLF4J, winston, pino) with an appropriate level.",
        frozenset(JS | JVM), skip_tests=True, max_per_file=3,
    ),
    Rule(
        "MNT009", "var declaration", "low", "style",
        _r(r"^\s*var\s+\w"),
        "var is function-scoped and hoisted, which causes surprising bugs in loops and closures.",
        "Use const by default and let when the value is reassigned.",
        frozenset({"javascript", "typescript"}), max_per_file=3,
    ),
    Rule(
        "MNT010", "Wildcard import", "low", "style",
        _r(r"^\s*import\s+(?:static\s+)?[\w.]+\.\*\s*;"),
        "Wildcard imports hide where names come from and can cause ambiguous-name compile errors.",
        "Import the specific classes you use (most IDEs can do this automatically).",
        frozenset({"java"}),
    ),
    # --------------------------------------------------------------- performance
    Rule(
        "PERF004", "SELECT * query", "low", "performance",
        _r(r"(?i)\bselect\s+\*\s+from\b"),
        "SELECT * transfers every column, breaks when the schema changes, and blocks index-only scans.",
        "Select only the columns the code needs.",
        frozenset(CODE_WITH_SQL | {"sql"}), max_per_file=3,
    ),
]


# --------------------------------------------------------------------- more languages
C_LIKE = {"c", "cpp", "objectivec"}
EXTRA_RULES: list[Rule] = [
    # C / C++
    Rule("C001", "Unbounded buffer read", "critical", "security", _r(r"\bgets\s*\("),
         "gets() cannot limit input length, so any long line overflows the buffer.",
         "Use fgets(buf, sizeof buf, stdin) instead.", frozenset(C_LIKE)),
    Rule("C002", "Unbounded string copy", "high", "security", _r(r"\b(?:strcpy|strcat|sprintf|vsprintf)\s*\("),
         "These functions write past the destination buffer when the source is longer than expected.",
         "Use strncpy/strncat/snprintf with the destination size, or std::string in C++.", frozenset(C_LIKE)),
    Rule("C003", "scanf without a width", "high", "security", _r(r"\bscanf\s*\(\s*\"[^\"]*%s"),
         "%s without a width reads an unlimited number of characters into a fixed buffer.",
         "Give a width, e.g. scanf(\"%63s\", name) for char name[64].", frozenset(C_LIKE)),
    Rule("C004", "Shell command via system()", "medium", "security", _r(r"(?<![\w.])system\s*\("),
         "system() runs a shell; any user input in the command allows command injection.",
         "Call the program directly (execv/posix_spawn) with an argument list.", frozenset(C_LIKE)),
    Rule("C005", "using namespace std", "low", "style", _r(r"^\s*using\s+namespace\s+std\s*;"),
         "Pulling all of std into the global namespace causes name clashes, especially in headers.",
         "Import only what you need (using std::vector;) or prefix with std::.", frozenset({"cpp"})),
    # C#
    Rule("CS001", "async void method", "medium", "bug", _r(r"\basync\s+void\s+(?!On[A-Z])\w+\s*\("),
         "Exceptions thrown from async void methods cannot be caught by the caller and crash the process.",
         "Return Task instead of void (event handlers are the only exception).", frozenset({"csharp"})),
    Rule("CS002", "Blocking on async code", "medium", "bug", _r(r"\.Wait\(\s*\)|\.GetAwaiter\(\)\.GetResult\(\)|\.Result\b(?!\s*=)"),
         "Blocking on a Task can deadlock in UI and ASP.NET contexts and wastes a thread.",
         "Use await all the way up the call chain.", frozenset({"csharp"}), max_per_file=3),
    Rule("CS003", "Console output left in code", "low", "maintainability", _r(r"\bConsole\.Write(?:Line)?\s*\("),
         "Console output bypasses logging configuration.", "Use ILogger<T>.", frozenset({"csharp"}),
         skip_tests=True, max_per_file=3),
    # Go
    Rule("GO001", "Error ignored", "medium", "bug", _r(r"(?:^|[\s(,])_\s*(?:,\s*_\s*)?(?::=|=)\s*\w[\w.]*\(|,\s*_\s*:?=\s*\w[\w.]*\("),
         "The error returned by this call is discarded, so failures go unnoticed.",
         "Handle it: if err != nil { return fmt.Errorf(\"...: %w\", err) }.", frozenset({"go"}), max_per_file=4),
    Rule("GO002", "panic in normal code", "low", "maintainability", _r(r"(?<![\w.])panic\s*\("),
         "panic stops the program; libraries and handlers should return errors instead.",
         "Return an error to the caller.", frozenset({"go"}), skip_tests=True, max_per_file=3),
    Rule("GO003", "Debug print left in code", "low", "maintainability", _r(r"\bfmt\.Print(?:ln|f)?\s*\("),
         "fmt.Print bypasses structured logging.", "Use log/slog.", frozenset({"go"}), skip_tests=True, max_per_file=3),
    # Rust
    Rule("RS001", "unwrap() can panic", "medium", "bug", _r(r"\.unwrap\(\s*\)"),
         "unwrap() panics on None/Err and crashes the program.",
         "Use ? to propagate the error, or match / unwrap_or_else to handle it.", frozenset({"rust"}),
         skip_tests=True, max_per_file=4),
    Rule("RS002", "unsafe block", "low", "security", _r(r"\bunsafe\s*\{"),
         "unsafe disables Rust's memory-safety checks for this block.",
         "Keep unsafe blocks minimal and document the invariant that makes them sound.", frozenset({"rust"})),
    # Kotlin / Swift / Dart
    Rule("KT001", "Non-null assertion (!!)", "medium", "bug", _r(r"\w[\w)\]]*!!"),
         "!! throws NullPointerException when the value is null.",
         "Use ?.let { }, ?: default, or requireNotNull(x) { \"message\" }.", frozenset({"kotlin"}), max_per_file=4),
    Rule("SW001", "Forced try (try!)", "medium", "bug", _r(r"\btry!\s"),
         "try! crashes the app when the call throws.", "Use do/catch or try? with a fallback.", frozenset({"swift"})),
    Rule("SW002", "Forced cast (as!)", "low", "bug", _r(r"\bas!\s"),
         "as! crashes when the cast fails.", "Use as? with guard let.", frozenset({"swift"}), max_per_file=3),
    Rule("PRINT01", "Debug print left in code", "low", "maintainability", _r(r"^\s*(?:println|print|puts|p|pp|IO\.inspect|IO\.puts|console\.log)\s*[\(\s'\"]"),
         "Debug output bypasses log levels.", "Use the language's logger.",
         frozenset({"kotlin", "swift", "dart", "ruby", "elixir", "scala", "lua", "julia"}), skip_tests=True, max_per_file=3),
    # PHP
    Rule("PHP001", "SQL built from request data", "critical", "security",
         _r(r"(?:mysqli?_query|->query|->exec)\s*\([^;]*\$_(?:GET|POST|REQUEST|COOKIE)"),
         "Request parameters go straight into a SQL query, so anyone can run their own SQL.",
         "Use PDO prepared statements: $stmt = $pdo->prepare('... WHERE id = ?'); $stmt->execute([$id]);",
         frozenset({"php"})),
    Rule("PHP002", "Request data echoed to the page", "high", "security",
         _r(r"\b(?:echo|print)\b[^;]*\$_(?:GET|POST|REQUEST|COOKIE)"),
         "Echoing request data without escaping allows cross-site scripting (XSS).",
         "Wrap output in htmlspecialchars($value, ENT_QUOTES, 'UTF-8').", frozenset({"php"})),
    Rule("PHP003", "Weak password hash", "high", "security", _r(r"\b(?:md5|sha1)\s*\(\s*\$\w*pass"),
         "md5/sha1 password hashes are cracked in seconds.", "Use password_hash() and password_verify().",
         frozenset({"php"})),
    # Ruby / Elixir / Lua / Perl
    Rule("RB001", "Shell command with interpolation", "high", "security",
         _r(r"(?:system|exec|spawn|%x|`)[\s(]*[\"'`][^\"'`]*#\{"),
         "Interpolating values into a shell command allows command injection.",
         "Pass arguments separately: system('ls', dir).", frozenset({"ruby"})),
    Rule("RB002", "Dynamic code execution", "high", "security", _r(r"(?<![\w.])(?:eval|instance_eval|class_eval)\s*[\(\s]"),
         "eval runs arbitrary strings as code.", "Use a lookup table or public_send with an allow-list.",
         frozenset({"ruby"})),
    Rule("LUA001", "Dynamic code execution", "high", "security", _r(r"\b(?:loadstring|load|dofile)\s*\("),
         "load/loadstring execute arbitrary code.", "Parse data explicitly or load from trusted files only.",
         frozenset({"lua"})),
    Rule("EX001", "Atom created from input", "medium", "bug", _r(r"String\.to_atom\s*\("),
         "Atoms are never garbage-collected; creating them from input can exhaust memory.",
         "Use String.to_existing_atom/1 or keep the value as a string.", frozenset({"elixir"})),
    # Shell / PowerShell
    Rule("SH001", "Dangerous rm -rf", "high", "bug", _r(r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+(?:/\s|/$|\"?\$\w+\"?/?\s*$|\"?\$\{?\w+\}?/)"),
         "If the variable is empty this deletes far more than intended (possibly /).",
         "Guard it: rm -rf \"${DIR:?}\"/ and run with set -euo pipefail.", frozenset({"shell"})),
    Rule("SH002", "Piping a download into a shell", "medium", "security", _r(r"\b(?:curl|wget)\b[^|]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b"),
         "The remote script runs unseen; a compromised server owns your machine.",
         "Download, verify the checksum, inspect, then run.", frozenset({"shell"})),
    Rule("SH003", "eval in a script", "medium", "security", _r(r"^\s*eval\s"),
         "eval re-parses its arguments, so data becomes code.", "Use arrays and direct commands.",
         frozenset({"shell"})),
    Rule("PS001", "Invoke-Expression", "high", "security", _r(r"(?i)\b(?:Invoke-Expression|iex)\b"),
         "Invoke-Expression runs strings as code.", "Call commands directly with parameters.",
         frozenset({"powershell"})),
    # SQL
    Rule("SQL001", "DELETE without WHERE", "high", "bug", _r(r"(?i)^\s*delete\s+from\s+[\w.\"`\[\]]+\s*;"),
         "This deletes every row in the table.", "Add a WHERE clause, or use TRUNCATE if that is the intent.",
         frozenset({"sql"})),
    Rule("SQL002", "UPDATE without WHERE", "high", "bug", _r(r"(?i)^\s*update\s+[\w.\"`\[\]]+\s+set\s+(?:(?!\bwhere\b)[^;])*;"),
         "This updates every row in the table.", "Add a WHERE clause.", frozenset({"sql"})),
    Rule("SQL003", "GRANT ALL", "low", "security", _r(r"(?i)\bgrant\s+all\b"),
         "Granting every privilege violates least privilege.", "Grant only the operations the role needs.",
         frozenset({"sql"})),
    # Solidity
    Rule("SOL001", "tx.origin used for authorization", "high", "security", _r(r"\btx\.origin\b"),
         "tx.origin can be spoofed through a malicious intermediate contract (phishing attack).",
         "Use msg.sender for authorization.", frozenset({"solidity"})),
    Rule("SOL002", "Block timestamp as randomness", "medium", "security", _r(r"\bblock\.(?:timestamp|difficulty|prevrandao)\b.*%"),
         "Miners/validators can influence these values, so they are not random.",
         "Use a verifiable randomness oracle (e.g. Chainlink VRF).", frozenset({"solidity"})),
    Rule("SOL003", "Low-level call with value", "medium", "security", _r(r"\.call\{\s*value\s*:"),
         "Sending Ether with .call before updating state enables reentrancy attacks.",
         "Update state first (checks-effects-interactions) and use a ReentrancyGuard.", frozenset({"solidity"})),
    # Infrastructure
    Rule("DK001", "Unpinned base image", "low", "maintainability", _r(r"(?i)^\s*FROM\s+(?!scratch\b)[\w./-]+(?::latest)?(?:\s+AS\s+\w+)?\s*$"),
         "Without a version tag the build changes whenever the base image is updated.",
         "Pin a version, e.g. FROM node:22-alpine.", frozenset({"dockerfile"})),
    Rule("DK002", "Container runs as root", "medium", "security", _r(r"(?i)^\s*USER\s+root\s*$"),
         "Processes running as root make a container escape far more damaging.",
         "Create a user and switch to it: RUN useradd -r app && USER app.", frozenset({"dockerfile"})),
    Rule("DK003", "ADD from a URL", "low", "security", _r(r"(?i)^\s*ADD\s+https?://"),
         "ADD downloads without checksum verification.", "Use curl with a checksum check in a RUN step.",
         frozenset({"dockerfile"})),
    Rule("K8S001", "Privileged container", "high", "security", _r(r"^\s*privileged\s*:\s*true"),
         "A privileged container has full access to the host.", "Remove privileged and grant specific capabilities.",
         frozenset({"yaml"}), code_only=False),
    Rule("TF001", "Open to the whole internet", "medium", "security", _r(r"[\"']0\.0\.0\.0/0[\"']"),
         "This rule allows traffic from any IP address.", "Restrict cidr_blocks to known ranges.",
         frozenset({"terraform"})),
    Rule("TF002", "Public storage bucket", "high", "security", _r(r"acl\s*=\s*[\"']public-read(?:-write)?[\"']"),
         "Anyone on the internet can read this bucket.", "Use private ACLs and grant access through IAM.",
         frozenset({"terraform"})),
    # HTML / CSS
    Rule("HTML001", "target=_blank without rel=noopener", "low", "security",
         _r(r"<a\b(?=[^>]*target=[\"']_blank[\"'])(?![^>]*rel=[\"'][^\"']*noopener)[^>]*>"),
         "The opened page can control the original tab through window.opener.",
         "Add rel=\"noopener noreferrer\".", frozenset({"html", "vue", "svelte", "javascript", "typescript"}), max_per_file=3),
    Rule("HTML002", "Image without alt text", "low", "style", _r(r"<img\b(?![^>]*\balt=)[^>]*>"),
         "Screen readers cannot describe images without alt text.", "Add alt=\"...\" (alt=\"\" for decorative images).",
         frozenset({"html", "vue", "svelte", "javascript", "typescript"}), max_per_file=3),
    Rule("CSS001", "!important", "low", "style", _r(r"!important"),
         "!important breaks the cascade and makes styles hard to override.",
         "Increase selector specificity or restructure the styles instead.", frozenset({"css", "scss"}), max_per_file=3),
]
REGEX_RULES.extend(EXTRA_RULES)

# Rules whose pattern looks inside string literals (SQL text, shell commands, HTML attributes, CIDRs ...).
_RAW_IDS = {
    "SEC003", "BUG002", "PERF004", "SEC005", "SEC006", "SEC007", "SEC008", "SEC009", "C003", "RB001", "SH001",
    "SH002", "PHP001", "PHP002", "PHP003", "HTML001", "HTML002", "DK001", "DK002", "DK003", "K8S001", "TF001",
    "TF002", "SQL001", "SQL002", "SQL003", "SOL002", "EX001", "PS001",
}
REGEX_RULES[:] = [Rule(**{**r.__dict__, "raw": r.raw or r.id in _RAW_IDS}) for r in REGEX_RULES]


# --------------------------------------------------------------------- secrets
_SECRET_KEY_RE = re.compile(
    r"""(?i)(?:^|[\s{,(])["']?([\w.\-]*(?:password|passwd|pwd|secret|api[_\-]?key|apikey|access[_\-]?token|auth[_\-]?token|client[_\-]?secret|private[_\-]?key)[\w.\-]*)["']?\s*[:=]\s*(?:["']([^"'\n]{6,})["']|([^\s"',;#}{]{8,}))"""
)
_PLACEHOLDER_HINTS = (
    "changeme", "change-me", "change_me", "your", "example", "xxxx", "placeholder", "dummy", "sample",
    "<", "${", "{{", "process.env", "os.environ", "getenv", "env(", "secrets.", "none", "null",
    "redacted", "****", "todo", "password123", "test", "notasecret", "localdev",
)


def find_secret(line: str, config_file: bool = False) -> str | None:
    """Return the key name if the line assigns a literal that looks like a real secret.

    In source code only quoted literals count (an unquoted value is a variable or call).
    In config files (.yml, .properties, .env) unquoted values are literals too.
    """
    match = _SECRET_KEY_RE.search(line)
    if not match:
        return None
    key = match.group(1)
    quoted, unquoted = match.group(2), match.group(3)
    if unquoted and not config_file:
        return None
    # `cond ? 'new-password' : 'current-password'` is a ternary between two strings, not an assignment.
    if re.search(r"\?\s*$", line[: match.start(1)].rstrip("'\" ")):
        return None
    value = (quoted or unquoted or "").strip()
    lowered = value.lower()
    if not value or any(h in lowered for h in _PLACEHOLDER_HINTS):
        return None
    if value.startswith(("$", "@", "%", "#{")):
        return None
    # kebab-case words in code are identifiers or HTML tokens (e.g. autocomplete values), not secrets
    if not config_file and re.fullmatch(r"[a-z]+(?:-[a-z]+)+", value):
        return None
    # Very low-entropy values ("aaaaaa", "123456") are usually placeholders.
    if len(set(value)) < 4:
        return None
    return key
