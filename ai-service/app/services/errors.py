"""Error explainer: stack-trace parsing, a built-in knowledge base, and model-backed diagnosis."""
from __future__ import annotations

import re
from dataclasses import dataclass

from app.llm import LLMClient
from app.prompts import EXPLAIN_ERROR
from app.schemas import ErrorLocation, ExplainErrorRequest, ExplainErrorResponse
from app.services.common import ask_json, fallback_warning

OFFLINE = "Offline engine (error knowledge base)"
FRAMEWORK_PREFIXES = ("java.", "javax.", "jdk.", "sun.", "com.sun.", "org.springframework.", "org.hibernate.",
                      "org.apache.", "jakarta.", "kotlin.", "reactor.", "io.netty.")


@dataclass(frozen=True)
class KnownError:
    pattern: re.Pattern
    error_type: str
    language: str
    title: str
    summary: str
    root_cause: str
    steps: tuple[str, ...]


def _k(pattern, error_type, language, title, summary, root_cause, *steps):
    return KnownError(re.compile(pattern, re.I | re.M), error_type, language, title, summary, root_cause, steps)


KNOWLEDGE_BASE: list[KnownError] = [
    # ------------------------------------------------------------------ Java / Spring
    _k(r"NullPointerException", "NullPointerException", "java", "Null reference dereferenced",
       "The code called a method or read a field on a variable that was null.",
       "A value expected to be initialised was null at runtime — often a missing dependency injection, an "
       "uninitialised field, a map lookup that missed, or a repository call that returned nothing.",
       "Open the top application frame in the stack trace and find which expression on that line can be null.",
       "Trace where that value is assigned and why it was not set (constructor, @Autowired, query result).",
       "Guard it with Objects.requireNonNull, Optional, or an early return — or fix the initialisation.",
       "Add a unit test that reproduces the null case."),
    _k(r"ArrayIndexOutOfBoundsException|IndexOutOfBoundsException|StringIndexOutOfBounds", "IndexOutOfBoundsException",
       "java", "Index outside collection bounds", "The code accessed an element position that does not exist.",
       "A loop or index calculation went one past the end (off-by-one), or the collection was smaller than assumed.",
       "Check loop bounds use < size() rather than <= size().",
       "Verify the collection is non-empty before reading index 0.",
       "Prefer enhanced for-loops or streams where you do not need the index."),
    _k(r"NumberFormatException", "NumberFormatException", "java", "Text could not be parsed as a number",
       "Integer.parseInt or similar received text that is not a valid number.",
       "Input such as an empty string, whitespace, a decimal, or a non-numeric value reached a numeric parser.",
       "Trim and validate the input before parsing.", "Catch NumberFormatException at the input boundary and return a validation error.",
       "Use the right parser for the format (Double.parseDouble for decimals)."),
    _k(r"ClassCastException", "ClassCastException", "java", "Object cast to an incompatible type",
       "An object was cast to a class it does not belong to.",
       "Raw types, unchecked generics, or deserialisation produced a different runtime type than the code assumed.",
       "Check the actual runtime type with a debugger or getClass().", "Remove raw types and add generic parameters.",
       "Use instanceof pattern matching before casting."),
    _k(r"ConcurrentModificationException", "ConcurrentModificationException", "java", "Collection modified while iterating",
       "A list or map changed while a loop was walking through it.",
       "Elements were added or removed inside a for-each loop over the same collection, or another thread modified it.",
       "Use Iterator.remove() or collection.removeIf(...) instead of removing inside for-each.",
       "Collect changes in a separate list and apply them after the loop.",
       "For shared collections across threads, use ConcurrentHashMap or CopyOnWriteArrayList."),
    _k(r"StackOverflowError", "StackOverflowError", "java", "Infinite or too-deep recursion",
       "A method kept calling itself until the call stack ran out of space.",
       "A recursive method has no reachable base case, or two objects call each other (e.g. toString/hashCode or JSON "
       "serialisation of bidirectional JPA relationships).",
       "Look for the repeating frames in the stack trace to find the cycle.",
       "Add or fix the base case of the recursion.",
       "For JPA entities, add @JsonIgnore/@JsonManagedReference on one side of the relationship, and exclude it from toString."),
    _k(r"OutOfMemoryError", "OutOfMemoryError", "java", "JVM ran out of heap memory",
       "The application allocated more memory than the JVM heap allows.",
       "Loading a large result set or file fully into memory, an unbounded cache, or a memory leak.",
       "Capture a heap dump (-XX:+HeapDumpOnOutOfMemoryError) and inspect the largest objects.",
       "Stream or paginate large data instead of loading it all.", "Raise -Xmx only after fixing the root cause."),
    _k(r"UnsatisfiedDependencyException|NoSuchBeanDefinitionException|required a bean of type", "UnsatisfiedDependencyException",
       "java", "Spring could not find a bean to inject", "Spring tried to inject a dependency that is not registered as a bean.",
       "The class is missing @Service/@Component/@Repository, lives outside the component-scan package, or its own "
       "dependencies failed to load.",
       "Read the last 'Caused by' line to see which bean type is missing.",
       "Annotate the class with @Service, @Component, or @Repository.",
       "Make sure it is under the package of your @SpringBootApplication class (or add @ComponentScan).",
       "If it is an interface, check an implementation exists and is a bean."),
    _k(r"BeanCreationException", "BeanCreationException", "java", "A Spring bean failed to start",
       "Spring could not create one of the application's beans.",
       "The bean's constructor or initialisation threw an exception — the real cause is in the nested 'Caused by'.",
       "Scroll to the deepest 'Caused by:' in the log; that is the real error.",
       "Fix that underlying exception (often configuration, a database connection, or a missing property)."),
    _k(r"Port \d+ (?:was )?already in use|Address already in use|EADDRINUSE", "PortInUse", "general",
       "Port already in use", "Another process is already listening on the port the app wants.",
       "A previous instance of the app (or another service) is still running on that port.",
       "Find the process: `lsof -i :8080` (macOS/Linux) or `netstat -ano | findstr :8080` (Windows).",
       "Stop it, or change the port (server.port in application.yml, PORT for Node)."),
    _k(r"LazyInitializationException", "LazyInitializationException", "java", "Lazy JPA relation read outside a session",
       "A lazily loaded relationship was accessed after the database session closed.",
       "The entity was returned from a @Transactional method and its LAZY collection was touched later (often by JSON serialisation).",
       "Return DTOs from the service layer instead of entities.",
       "Fetch what you need with JOIN FETCH or an @EntityGraph.", "Avoid enabling open-in-view as a fix."),
    _k(r"DataIntegrityViolationException|ConstraintViolationException|duplicate key|Duplicate entry|unique constraint",
       "DataIntegrityViolation", "sql", "Database constraint violated",
       "The insert or update broke a database rule such as a unique or not-null constraint.",
       "The data being saved duplicates a unique value or leaves a required column empty.",
       "Read the constraint name in the message to see which column is affected.",
       "Validate input before saving, and check for existing records before inserting.",
       "Return a 409 Conflict or 400 Bad Request instead of a 500."),
    _k(r"relation \"?\w+\"? does not exist|Table '.*' doesn't exist|no such table", "MissingTable", "sql",
       "Table does not exist", "The query refers to a table the database does not have.",
       "Migrations have not run, the schema/database name is wrong, or the table name's case does not match.",
       "Run your migrations (Flyway/Liquibase) or set spring.jpa.hibernate.ddl-auto for development.",
       "Check the connection URL points at the right database and schema."),
    _k(r"Connection refused|ECONNREFUSED|Communications link failure", "ConnectionRefused", "general",
       "Connection refused", "Nothing is accepting connections at the address the app is calling.",
       "The target service (database, API, cache) is not running, or the host/port in configuration is wrong.",
       "Check the service is running and listening on the configured port.",
       "Inside Docker, use the service name (e.g. `db`) instead of localhost.",
       "Verify firewall rules and environment variables."),
    # ------------------------------------------------------------------ Python
    _k(r"ModuleNotFoundError|ImportError: No module named", "ModuleNotFoundError", "python", "Python module not installed",
       "Python could not find a module the code imports.",
       "The package is not installed in the active environment, or the wrong virtualenv/interpreter is running.",
       "Activate the project's virtual environment.", "Install dependencies: pip install -r requirements.txt.",
       "Check the import name matches the package (e.g. `import cv2` comes from opencv-python)."),
    _k(r"KeyError", "KeyError", "python", "Dictionary key missing", "The code looked up a key the dictionary does not contain.",
       "The data shape differs from what the code expects — a typo, a missing field from an API, or different casing.",
       "Print or log the dictionary's keys at that point.", "Use dict.get(key, default) when the key is optional.",
       "Validate external data (e.g. with pydantic) before using it."),
    _k(r"IndexError", "IndexError", "python", "List index out of range", "The code read a position past the end of a list.",
       "The list is empty or shorter than assumed, often from an off-by-one in a loop.",
       "Check len() before indexing.", "Iterate over items directly rather than by index.",
       "Handle the empty-list case explicitly."),
    _k(r"'NoneType' object (?:has no attribute|is not subscriptable|is not iterable|is not callable)", "TypeError", "python",
       "Operation on None", "The code used a value that was None as if it were an object, list, or function.",
       "A function returned None (often a missing return statement, or a lookup that found nothing) and the caller "
       "used the result without checking.",
       "Find which variable is None on the failing line.", "Check every code path of the function that produced it returns a value.",
       "Add an explicit `if value is None:` guard or raise a clear error early."),
    _k(r"AttributeError", "AttributeError", "python", "Attribute does not exist", "The code accessed an attribute or method the object does not have.",
       "A typo, the wrong object type, or an API that changed between library versions.",
       "Check the object's type with type(obj) and its attributes with dir(obj).",
       "Confirm the library version matches the documentation you are following."),
    _k(r"TypeError", "TypeError", "python", "Wrong type for an operation", "An operation received a value of the wrong type.",
       "Mixing types (e.g. str + int), calling a function with the wrong number of arguments, or passing None.",
       "Read the message to see which types were involved.", "Convert explicitly (str(), int()) at the boundary.",
       "Add type hints and run mypy to catch these earlier."),
    _k(r"ZeroDivisionError", "ZeroDivisionError", "python", "Division by zero", "The code divided a number by zero.",
       "A denominator such as a count, total, or length was zero — often an empty input.",
       "Guard the division: return a default when the denominator is 0.", "Validate inputs that feed the denominator."),
    _k(r"RecursionError", "RecursionError", "python", "Maximum recursion depth exceeded", "A function recursed too deeply.",
       "The recursion has no reachable base case or the input is deeper than Python's limit (~1000).",
       "Check the base case is reached for every input.", "Convert deep recursion into an explicit loop with a stack."),
    _k(r"IndentationError|TabError", "IndentationError", "python", "Inconsistent indentation",
       "Python could not parse the file because of its indentation.", "Tabs and spaces are mixed, or a block is indented incorrectly.",
       "Configure the editor to insert 4 spaces for tabs.", "Re-indent the block shown in the error."),
    _k(r"FileNotFoundError|ENOENT|No such file or directory", "FileNotFoundError", "general", "File not found",
       "The program tried to open a file path that does not exist.",
       "The path is relative to a different working directory than expected, or the file was never created.",
       "Print the absolute path being opened.", "Build paths relative to the script (Path(__file__).parent) or configuration."),
    # ------------------------------------------------------------------ JavaScript / Node / React
    _k(r"Cannot read propert(?:y|ies) of (?:undefined|null)|undefined is not an object", "TypeError", "javascript",
       "Property read on undefined", "The code read a property from a value that was undefined or null.",
       "Data was not loaded yet (async), an API returned a different shape, or a variable was never assigned.",
       "Find the object before the dot on the failing line.",
       "Use optional chaining (obj?.prop) and defaults (?? []) for data that loads asynchronously.",
       "In React, render a loading state until the data arrives."),
    _k(r"is not a function", "TypeError", "javascript", "Called something that is not a function",
       "The code called a value as a function but it is undefined or another type.",
       "A wrong import (default vs named), a typo, or calling a method on the wrong object.",
       "Log the value's type before the call.", "Check named vs default imports match the module's exports."),
    _k(r"ReferenceError: (\w+) is not defined", "ReferenceError", "javascript", "Variable not defined",
       "The code used a name that does not exist in scope.", "A missing import or declaration, or a typo in the name.",
       "Import or declare the name.", "Check for typos and scope (block-scoped let/const)."),
    _k(r"Cannot find module|Module not found", "ModuleNotFound", "javascript", "Module cannot be resolved",
       "Node or the bundler could not find an imported package or file.",
       "The package is not installed, or a relative path or file extension is wrong.",
       "Run npm install.", "Check the relative path and file name casing (Linux is case-sensitive)."),
    _k(r"blocked by CORS policy|No 'Access-Control-Allow-Origin'", "CORS", "javascript", "Request blocked by CORS",
       "The browser blocked a request because the server did not allow this origin.",
       "The API does not send Access-Control-Allow-Origin for the front-end's origin.",
       "Allow the front-end origin on the server (Spring: CorsConfigurationSource; Express: cors()).",
       "In development, proxy API calls through the dev server (Vite server.proxy)."),
    _k(r"Unexpected token|SyntaxError", "SyntaxError", "general", "Syntax error",
       "The parser hit something it did not expect.",
       "A missing bracket, comma, or quote — or parsing HTML/text as JSON (e.g. an error page returned instead of JSON).",
       "Look just before the reported position for an unclosed bracket or quote.",
       "If it is JSON.parse, log the raw response — it is probably not JSON."),
    _k(r"Too many re-renders|Maximum update depth exceeded", "ReactRenderLoop", "javascript", "React render loop",
       "A component keeps updating state during render.",
       "setState is called directly in the render body, or a useEffect updates a value that is also in its dependency list.",
       "Move state updates into event handlers or useEffect.", "Check useEffect dependency arrays for values the effect itself changes."),
    # ------------------------------------------------------------------ C / C++
    _k(r"Segmentation fault|SIGSEGV|core dumped", "SegmentationFault", "c", "Segmentation fault",
       "The program read or wrote memory it does not own.",
       "A null or dangling pointer was dereferenced, an array index went out of bounds, or the stack overflowed "
       "from deep recursion.",
       "Compile with -g -fsanitize=address and run again: AddressSanitizer prints the exact line.",
       "Check every pointer for NULL before use and every index against the array length.",
       "Run under gdb (type bt after the crash) or valgrind to see the failing frame."),
    _k(r"undefined reference to|unresolved external symbol|ld returned 1 exit status", "LinkerError", "c",
       "Linker cannot find a function", "The code compiled, but the linker could not find a function's implementation.",
       "A .c/.cpp file is missing from the build, a library flag (-lm, -lpthread) is missing, or the declaration and "
       "definition signatures differ.",
       "Add the missing source file to the build command or CMakeLists.txt.",
       "Link the library (for example -lm for math.h).",
       "Check the function is defined with exactly the declared signature."),
    # ------------------------------------------------------------------ Go
    _k(r"invalid memory address or nil pointer dereference", "NilPointer", "go", "Nil pointer dereference",
       "The code used a pointer, map or interface that was nil.",
       "A struct pointer was never initialised, a map was declared but not made, or an error was ignored and its "
       "result used.",
       "Find the nil value on the first line of your code in the goroutine trace.",
       "Initialise with &T{} or make(map[K]V).", "Check err != nil before using the other return value."),
    _k(r"declared and not used|imported and not used", "UnusedVariable", "go", "Unused variable or import",
       "Go refuses to compile code with unused variables or imports.",
       "A variable or import is left over from an edit.",
       "Remove it, or assign to _ for an intentionally ignored value.",
       "Run goimports to manage imports automatically."),
    # ------------------------------------------------------------------ C# / .NET
    _k(r"NullReferenceException|Object reference not set to an instance", "NullReferenceException", "csharp",
       "Null reference", "The code used a member of an object that was null.",
       "A field, dependency or query result was null when the code expected an object.",
       "Find the expression before the dot on the failing line.",
       "Enable nullable reference types (<Nullable>enable</Nullable>) to catch these at compile time.",
       "Use ?. and ?? or guard with ArgumentNullException.ThrowIfNull."),
    _k(r"Sequence contains no (?:matching )?elements", "InvalidOperationException", "csharp",
       "First() on an empty sequence", "LINQ First() or Single() found no matching element.",
       "The query returned nothing for this input.", "Use FirstOrDefault() and handle null.",
       "Check the filter condition and the data."),
    # ------------------------------------------------------------------ Rust
    _k(r"error\[E0382\]|borrow of moved value|use of moved value", "E0382", "rust", "Value used after move",
       "A value was used after its ownership moved elsewhere.",
       "Passing a non-Copy value by value (or into a closure) moves it, so the original binding is no longer valid.",
       "Pass a reference (&value) if the callee only needs to read it.",
       "Clone it if both places need ownership.",
       "Restructure so the value is used before it is moved."),
    _k(r"error\[E0502\]|cannot borrow .* as mutable because it is also borrowed", "E0502", "rust",
       "Conflicting borrows", "A value is borrowed mutably while an immutable borrow is still alive.",
       "A reference from the first borrow is still used after the mutable borrow starts.",
       "Finish using the immutable reference before mutating.",
       "Copy out the data you need first (for example let len = v.len();)."),
    _k(r"thread '.*' panicked at|called `(?:Option|Result)::unwrap\(\)`", "Panic", "rust", "Rust panic",
       "The program stopped because of an unwrap(), expect() or explicit panic.",
       "A value was None or Err where the code assumed success.",
       "Replace unwrap() with ? or a match.", "Run with RUST_BACKTRACE=1 to see the full call stack."),
    # ------------------------------------------------------------------ Kotlin / Swift / PHP / Ruby
    _k(r"KotlinNullPointerException", "KotlinNullPointerException", "kotlin",
       "!! on a null value", "A !! assertion was applied to a null value.",
       "The value was null where the code asserted it never would be.",
       "Replace !! with ?.let { } or ?: default.", "Find why the value is null and fix the source."),
    _k(r"Unexpectedly found nil while (?:implicitly )?unwrapping", "NilUnwrap", "swift", "Force-unwrapped nil",
       "An optional was force-unwrapped with ! while it was nil.", "The optional had no value at that moment.",
       "Use if let / guard let instead of !.", "For IBOutlets, check the outlet is connected in the storyboard."),
    _k(r"Undefined (?:index|array key|variable|offset)", "UndefinedIndex", "php", "Undefined index or variable",
       "PHP read an array key or variable that does not exist.",
       "The form field or array key is missing for this request.",
       "Use $value = $_POST['name'] ?? null; and validate it.", "Check the field names match the HTML form."),
    _k(r"undefined method .* for nil|NoMethodError", "NoMethodError", "ruby", "Method called on nil",
       "A method was called on nil (or on an object that does not define it).",
       "A lookup returned nil, often find_by or a hash key that does not exist.",
       "Use safe navigation (&.) or find! to fail loudly.", "Check the record or key exists."),
    # ------------------------------------------------------------------ tooling
    _k(r"ERESOLVE|unable to resolve dependency tree", "ERESOLVE", "javascript", "npm dependency conflict",
       "npm found packages that require incompatible versions of a shared dependency.",
       "Two packages declare different peer-dependency versions (for example of react).",
       "Upgrade the package that pins the old version.",
       "As a temporary workaround: npm install --legacy-peer-deps."),
    _k(r"Could not resolve dependencies for project|Could not find artifact", "MavenResolution", "java",
       "Maven cannot download a dependency", "Maven could not find a dependency in the configured repositories.",
       "The version does not exist, the repository is missing from pom.xml, or the network blocks Maven Central.",
       "Check the groupId, artifactId and version on search.maven.org.",
       "Run mvn -U clean install to refresh the local cache."),
    _k(r"permission denied while trying to connect to the Docker daemon", "DockerPermission",
       "general", "Docker permission denied", "Your user is not allowed to talk to the Docker daemon.",
       "The user is not in the docker group.", "Run sudo usermod -aG docker $USER, then log out and back in.",
       "On Docker Desktop, make sure it is running."),
    _k(r"\(fetch first\)|failed to push some refs|non-fast-forward", "PushRejected", "git",
       "Git push rejected", "The remote branch has commits you do not have locally.",
       "Someone else pushed (or you pushed from another machine) since your last pull.",
       "Run git pull --rebase.", "Resolve any conflicts, then git push."),
    _k(r"CUDA out of memory|OutOfMemoryError: CUDA", "CudaOOM", "python", "GPU out of memory",
       "The model or batch does not fit in GPU memory.",
       "Batch size, sequence length or model size is too large for the GPU.",
       "Lower the batch size.", "Use mixed precision (torch.autocast) or gradient accumulation.",
       "In notebooks, restart the kernel or call torch.cuda.empty_cache() between runs."),
    _k(r"UnicodeDecodeError", "UnicodeDecodeError", "python", "File is not in the expected encoding",
       "Python could not decode the file's bytes as text.",
       "The file is not UTF-8 (often Windows-1252) or it is a binary file.",
       "Open with an explicit encoding: open(path, encoding='utf-8', errors='replace').",
       "Check you are not reading a binary file as text."),
    _k(r"CONFLICT \(content\)|Automatic merge failed", "MergeConflict", "git", "Git merge conflict",
       "Git could not merge two branches automatically.", "Both branches changed the same lines.",
       "Open the files listed and resolve the <<<<<<< / >>>>>>> sections.", "git add the resolved files, then git commit."),
]


def find_location(error: str) -> ErrorLocation | None:
    # Java: first application frame
    for m in re.finditer(r"at\s+([\w.$<>]+)\(([\w.]+\.(?:java|kt)):(\d+)\)", error):
        if not m.group(1).startswith(FRAMEWORK_PREFIXES):
            return ErrorLocation(file=m.group(2), line=int(m.group(3)))
    # Python: innermost frame
    py = re.findall(r'File "([^"]+)", line (\d+)', error)
    if py:
        app_frames = [f for f in py if "site-packages" not in f[0] and not f[0].startswith("<")] or py
        file, line = app_frames[-1]
        return ErrorLocation(file=file, line=int(line))
    # .NET: "at Shop.Cart.Total() in C:\\src\\Cart.cs:line 42"
    cs = re.search(r"in (.+?\.(?:cs|fs|vb)):line (\d+)", error)
    if cs:
        return ErrorLocation(file=cs.group(1).replace("\\", "/").split("/")[-1], line=int(cs.group(2)))
    # Rust compiler: "--> src/main.rs:4:5"
    rs = re.search(r"-->\s*([\w./\\-]+\.rs):(\d+)", error)
    if rs:
        return ErrorLocation(file=rs.group(1), line=int(rs.group(2)))
    # Node / browser
    for m in re.finditer(r"\(?((?:[A-Za-z]:)?[^\s()]+\.(?:js|jsx|ts|tsx|mjs|cjs|vue)):(\d+):\d+\)?", error):
        if "node_modules" not in m.group(1) and "node:internal" not in m.group(1):
            return ErrorLocation(file=m.group(1), line=int(m.group(2)))
    generic = re.search(r"([\w./\\-]+\.\w{1,5}):(\d+)", error)
    if generic:
        return ErrorLocation(file=generic.group(1), line=int(generic.group(2)))
    return None


def guess_language(error: str, hint: str | None) -> str:
    if hint:
        return hint.lower()
    if re.search(r"\.cs:line \d+|System\.\w+Exception", error):
        return "csharp"
    if re.search(r"\.java:\d+|Exception in thread|at [\w.$]+\(", error):
        return "java"
    if "Traceback (most recent call last)" in error or re.search(r'File ".*\.py"', error):
        return "python"
    if re.search(r"\.(?:js|jsx|ts|tsx):\d+|node:internal|Uncaught|npm ERR", error):
        return "javascript"
    if re.search(r"goroutine \d+|\.go:\d+", error):
        return "go"
    if re.search(r"error\[E\d{4}\]|\.rs:\d+|panicked at", error):
        return "rust"
    if re.search(r"Segmentation fault|undefined reference to|\.(?:c|cpp|h):\d+", error):
        return "c"
    return "general"


def offline_explain(req: ExplainErrorRequest) -> ExplainErrorResponse:
    error = req.error.strip()
    language = guess_language(error, req.language)
    location = find_location(error)
    first_line = next((l.strip() for l in error.splitlines() if l.strip()), "Unknown error")
    candidates = [k for k in KNOWLEDGE_BASE if k.pattern.search(error)]
    # Prefer an entry for the detected language, then the most specific (longest) error type.
    candidates.sort(key=lambda k: (k.language not in (language, "general", "sql", "git"), -len(k.error_type)))
    match = candidates[0] if candidates else None
    where = f" at `{location.file}:{location.line}`" if location and location.file else ""

    if match:
        caused_by = re.findall(r"Caused by: ([^\n]+)", error)
        explanation = (
            f"**What happened:** {match.summary}{where}.\n\n"
            f"**Why it happens:** {match.root_cause}\n\n"
            + (f"**Deepest cause in the trace:** `{caused_by[-1].strip()}`\n\n" if caused_by else "")
            + f"**Error line:** `{first_line[:300]}`"
        )
        return ExplainErrorResponse(
            title=match.title, summary=match.summary, error_type=match.error_type, language=language,
            location=location, root_cause=match.root_cause, explanation=explanation, fix_steps=list(match.steps),
            fixed_code=None, confidence="medium", provider=OFFLINE,
        )
    return ExplainErrorResponse(
        title="Unrecognised error", summary="This error is not in BugLens's offline knowledge base.",
        error_type=first_line.split(":")[0][:80], language=language, location=location,
        root_cause="Not enough information to determine the cause offline.",
        explanation=f"**Error line:** `{first_line[:300]}`\n\nConnect a language model for a full diagnosis.",
        fix_steps=["Read the first line of the error and the first stack frame from your own code.",
                   "Reproduce the error with the smallest possible input.",
                   "Search the exact error message together with your framework version."],
        confidence="low", provider=OFFLINE,
    )


async def explain_error(req: ExplainErrorRequest, llm: LLMClient) -> ExplainErrorResponse:
    if not llm.enabled:
        return offline_explain(req)
    language = guess_language(req.error, req.language)
    code_block = f"Relevant code:\n```{language}\n{req.code[:12000]}\n```" if req.code else "(no code provided)"
    prompt = EXPLAIN_ERROR.format(error=req.error[:12000], code_block=code_block, language=language)
    try:
        data = await ask_json(llm, prompt)
        loc = data.get("location") if isinstance(data.get("location"), dict) else None
        location = None
        if loc and (loc.get("file") or loc.get("line")):
            line = loc.get("line")
            location = ErrorLocation(file=loc.get("file"), line=int(line) if str(line).isdigit() else None)
        confidence = str(data.get("confidence", "medium")).lower()
        fixed = data.get("fixedCode")
        return ExplainErrorResponse(
            title=str(data.get("title", "Error explained")), summary=str(data.get("summary", "")),
            error_type=str(data.get("errorType", "Error")), language=str(data.get("language") or language),
            location=location or find_location(req.error), root_cause=str(data.get("rootCause", "")),
            explanation=str(data.get("explanation", "")), fix_steps=[str(s) for s in data.get("fixSteps", [])][:8],
            fixed_code=str(fixed) if fixed and str(fixed).lower() != "null" else None,
            confidence=confidence if confidence in ("high", "medium", "low") else "medium", provider=llm.label,
        )
    except Exception as exc:
        result = offline_explain(req)
        result.warning = fallback_warning(exc)
        return result
