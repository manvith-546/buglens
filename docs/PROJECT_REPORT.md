# BugLens – AI Developer Workspace

### Project report

---

## Abstract

Developers spend a large share of their time reading unfamiliar code, hunting bugs, deciphering stack traces, writing
tests and keeping documentation current. Existing tools address these tasks separately: static analyzers report rule
violations without explaining them, AI assistants answer questions without seeing the whole project, and repository
dashboards live on yet another site. **BugLens** combines them in one workspace. A developer uploads a project or
imports it from GitHub; BugLens computes a quality score, lists bugs and security issues with exact line numbers,
fixes them on request (presented as a reviewable diff that can be applied and undone), reviews code quality, generates
unit tests and documentation, explains error messages, answers questions about the codebase, and tracks repository
activity. It reads more than 50 programming languages, and every user keeps a private, searchable history of the work
they ran. The system is built from a React front end, a Spring Boot REST API and a
Python FastAPI service that combines a custom static-analysis engine with a pluggable large language model (LLM).
Because the static engine works without any model, every feature remains usable offline, and connecting a model
(Groq, Ollama, OpenAI, Anthropic or Gemini) upgrades the depth of the results.

**Keywords:** static analysis, large language models, code review, test generation, Spring Boot, FastAPI, React

---

## 1. Introduction

Modern software teams rely on many tools: linters, code-quality platforms, AI chat assistants, documentation
generators and Git hosting dashboards. Switching between them costs time and context, and each tool sees only part of
the picture. Students and junior developers are hit hardest because they also have to learn what each tool's output
means.

BugLens is a single web workspace where a developer can bring a codebase and ask, "What is wrong with this, and how
do I fix it?" It answers with evidence tied to specific files and lines, and it explains its findings in plain
language.

## 2. Problem statement

To design and implement a web-based developer workspace that analyzes an entire code project, detects bugs and
security risks, explains runtime errors, reviews code quality, generates unit tests and documentation, and tracks
GitHub repositories, while remaining usable without a paid AI service.

## 3. Objectives

1. Accept projects as zip uploads or GitHub imports and store only relevant source files safely.
2. Compute objective code metrics (lines, functions, cyclomatic complexity, comment density) and an explainable
   quality score.
3. Detect bugs and security issues with rule-based analysis and, optionally, an LLM.
4. Explain error messages and stack traces with the failing location, root cause and fix steps.
5. Generate unit tests (JUnit 5, pytest, Jest) and documentation (file docs and README).
6. Review code quality across readability, maintainability, reliability, security and performance.
7. Track GitHub repositories: commits, pull requests, issues, languages and contributors.
8. Provide a secure multi-user system with authentication and per-user data isolation.
9. Produce corrected code for findings, show it as a diff, and let the user apply it with a backup and undo.
10. Keep a private history of every analysis, fix and AI answer per user, browsable and searchable.
11. Support a wide range of languages (50+), with clearly stated depth of support per language.

## 4. Scope

**In scope:** Java, Python, JavaScript/TypeScript (full analysis), plus metrics and secret scanning for Go, Kotlin,
C/C++, C#, PHP, Ruby, Rust, Swift, Dart, SQL, shell and config files; single-user workspaces; public and token-backed
private GitHub repositories.

**Out of scope:** executing user code, automatic code modification, team workspaces and real-time collaboration.

## 5. Existing systems and their limitations

| Tool category | Strength | Limitation addressed by BugLens |
| --- | --- | --- |
| Static analyzers / linters | Fast, deterministic rule checks | Findings are terse; no explanation, tests or docs; often one language per tool |
| AI chat assistants | Natural-language explanations | Do not see the whole project unless the user pastes it; no persistent findings or score |
| Code-quality platforms | Dashboards and history | Need CI setup; generally do not write tests or explain stack traces |
| Git hosting dashboards | Repository activity | Separate from code analysis |

BugLens integrates these capabilities and degrades gracefully when no AI model is available.

## 6. Proposed system

BugLens has three tiers:

* **Presentation tier** – React 19 single-page app: dashboard, project workspace (overview, code, findings, docs,
  chat), error explainer, GitHub tracker, settings.
* **Application tier** – Spring Boot 3 REST API: JWT authentication, project storage, GitHub integration,
  persistence and orchestration.
* **Intelligence tier** – Python FastAPI service: static analysis engine and LLM prompts.

```mermaid
flowchart LR
    U[Developer] --> FE[React front end]
    FE -->|REST + JWT| BE[Spring Boot API]
    BE --> DB[(Database)]
    BE --> FS[(Project files)]
    BE -->|JSON| AI[FastAPI AI service]
    BE --> GH[GitHub API]
    AI --> SA[Static analyzer]
    AI -. optional .-> LLM[LLM provider]
```

## 7. Requirements

### 7.1 Functional requirements

| ID | Requirement |
| --- | --- |
| FR1 | Users can register, sign in and sign out. |
| FR2 | Users can upload a zip or import a GitHub repository as a project. |
| FR3 | The system shows a browsable file tree and syntax-highlighted code. |
| FR4 | The system analyzes a project and produces a score, grade, metrics, language breakdown, hotspots and findings. |
| FR5 | Users can run a bug scan, review, test generation or documentation on any source file. |
| FR6 | Users can paste an error and receive an explanation with location, root cause and fix steps. |
| FR7 | Users can generate a README for a project. |
| FR8 | Users can chat about a project with answers referencing files. |
| FR9 | Users can track GitHub repositories and view activity. |
| FR10 | The dashboard summarizes projects, findings, AI actions and recent activity. |
| FR11 | Users can press **Fix it** on a file or a single finding and see the corrected file as a diff with a change list. |
| FR12 | Users can apply a fix to the project, undo it, download the fixed file or copy it. |
| FR13 | Every AI result is saved to the user's history; the History page filters by kind and project, searches, opens entries and deletes them. |
| FR14 | Chat conversations are saved per project and can be reopened or deleted. |
| FR15 | Users can change their display name and password. |

### 7.2 Non-functional requirements

* **Security:** hashed passwords, token authentication, per-user data isolation, safe zip extraction.
* **Availability:** every feature works without an LLM (offline engine).
* **Performance:** analysis of a 10,000-line project completes in seconds on a laptop.
* **Usability:** responsive UI down to mobile widths; keyboard navigation and a command palette.
* **Portability:** runs locally (H2) or with Docker Compose (PostgreSQL).

### 7.3 Hardware and software requirements

| | Minimum |
| --- | --- |
| Processor | Dual-core 2 GHz |
| RAM | 8 GB (16 GB if running a local model with Ollama) |
| Disk | 2 GB free |
| OS | Windows 10/11, macOS or Linux |
| Software | Java 17+, Maven 3.9+, Python 3.11+, Node.js 20+, a modern browser; Docker optional |

## 8. System design

### 8.1 Use cases

```mermaid
flowchart LR
    Dev((Developer))
    Dev --- UC1[Register / sign in]
    Dev --- UC2[Upload or import project]
    Dev --- UC3[Run analysis]
    Dev --- UC4[Browse code and findings]
    Dev --- UC5[Find bugs / review / write tests / write docs]
    Dev --- UC6[Explain an error]
    Dev --- UC7[Chat about the project]
    Dev --- UC8[Track GitHub repository]
```

### 8.2 Data flow (level 1)

```mermaid
flowchart TB
    D[Developer] -->|zip / repo URL| P1[1. Ingest project]
    P1 -->|source files| S1[(File storage)]
    P1 -->|file index| S2[(Database)]
    D -->|analyze| P2[2. Analyze]
    S1 --> P2
    P2 -->|report, findings| S2
    D -->|file action| P3[3. AI actions]
    S1 --> P3
    P3 -->|results| S2
    D -->|error text| P4[4. Explain error]
    D -->|repo name| P5[5. Track repository]
    P5 <-->|REST| GH[GitHub]
    P5 --> S2
    S2 -->|dashboard data| D
```

### 8.3 Modules

| Module | Responsibility | Main classes / files |
| --- | --- | --- |
| Authentication | Registration, login, JWT validation | `AuthService`, `JwtService`, `JwtAuthFilter`, `SecurityConfig` |
| Project management | Upload, import, file tree, file content, deletion | `ProjectService`, `StorageService`, `ProjectController` |
| Analysis | Whole-project analysis and scoring | `AnalysisService` (Java), `static_analyzer.py`, `rules.py`, `python_checks.py` |
| AI actions | Bugs, review, tests, docs, chat | `AiService` (Java), `services/*.py`, `prompts.py`, `llm.py` |
| Fix it | Fix proposal, apply with backup, undo, single-file re-analysis | `FixService`, `StorageService` (Java), `services/fixer.py`, `FixSheet.jsx`, `lib/diff.js` |
| History | Per-user record of every AI result, chat threads | `HistoryService`, `HistoryText`, `HistoryController`, `pages/History.jsx` |
| Languages | Detection and support levels for 61 languages | `languages.py`, `Languages.java`, `lib/languages.js`, `lib/highlight.js` |
| Error explainer | Stack-trace parsing, knowledge base, model diagnosis | `services/errors.py` |
| GitHub tracker | Repository snapshot and sync | `GithubClient`, `GithubService` |
| Dashboard | Aggregated statistics and activity | `DashboardService`, `ActivityService` |
| User interface | All screens | `frontend/src/pages`, `frontend/src/components` |

### 8.4 Database design

See the entity-relationship diagram in [ARCHITECTURE.md](ARCHITECTURE.md#data-model). Tables: `users`, `projects`,
`project_files`, `analysis_reports`, `code_issues`, `ai_results`, `tracked_repos`, `activities`.

## 9. Implementation

### 9.1 Static analysis algorithm

For every file:

1. Detect the language from the extension.
2. Classify each line as code, comment or blank (handling block comments and comment markers inside strings).
3. Extract functions – with Python's `ast` module for Python, and signature matching plus brace counting for C-family
   languages.
4. Compute McCabe cyclomatic complexity for each function: 1 + the number of decision points (`if`, loops, `case`,
   `catch`, `&&`, `||`, ternary) and the maximum nesting depth.
5. Apply rules: regular-expression rules per language (for example SQL concatenation and weak hashes), Python AST
   checks (bare `except`, mutable default arguments, `eval`, `shell=True`, unused imports) and structural checks
   (empty catch blocks, `await` inside loops, string concatenation inside loops, long or complex functions).

### 9.2 Quality score

```
density        = Σ weight(finding) / max(KLOC, 1)       weights: critical 10, high 5, medium 2, low 0.5
issuePenalty   = 55 × (1 − e^(−density / 50))
complexity     = min(20, max(0, avgComplexity − 4) × 2.5)
comments       = 8 if commentRatio < 4 %, 4 if < 10 %, else 0
largeFiles     = min(8, 2 × files over 600 LOC)
score          = 100 − issuePenalty − complexity − comments − largeFiles
if any critical finding: score = min(score, 69)
grade          = A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, else F
```

The exponential form keeps the score bounded and fair for both small and large projects, and every deduction is shown
to the user under "Where the points went".

### 9.3 LLM integration

The AI service exposes one `LLMClient` interface with three implementations: any OpenAI-compatible endpoint (OpenAI,
Groq, Ollama, OpenRouter, LM Studio), Anthropic's Messages API and Google's Gemini API. Prompts request strict JSON;
responses are parsed defensively (code fences, leading prose and trailing commas are handled, with one retry).
Severities and categories are normalized. If the model fails, the service returns the offline result with a
`warning` so the user always gets an answer.

### 9.4 Retrieval for chat

The backend scores files by keyword matches in the path (+25 each) and in the content (+1 per hit, up to 15 per
keyword), always includes the open file, and sends the top six within a 48,000-character budget.

### 9.5 Security measures

BCrypt password hashing, HS256 JWTs, owner-scoped queries, zip-slip protection, file-size and count limits,
path-confined file reads, sanitized Markdown rendering and restricted CORS.

## 10. Testing

### 10.1 Strategy

* **Unit tests (Python, pytest):** analyzer rules, line classification, secret detection, scoring, every offline
  service and the parsing of model output (using a fake LLM).
* **Unit and integration tests (Java, JUnit 5):** zip extraction safety, GitHub URL parsing, the full
  register-login-access flow, and history isolation between two users, with MockMvc on an in-memory H2 database.
* **UI testing:** every screen exercised in demo mode in a headless browser at desktop and mobile widths.

### 10.2 Test cases

| ID | Module | Test case | Expected result |
| --- | --- | --- | --- |
| T1 | Analyzer | Java file with hard-coded key, SQL concatenation, empty catch, `==` on strings | SEC001, SEC003, BUG001, BUG002 reported on the right lines |
| T2 | Analyzer | Python file with bare except, mutable default, `shell=True`, `eval` | BUG001, BUG004, SEC006, SEC004 reported |
| T3 | Analyzer | Python file with a syntax error | Critical BUG000 with the line number |
| T4 | Analyzer | `"/api/**"` string in Java | Line classified as code, not a comment |
| T5 | Analyzer | `password = "changeme"` / `${DB_PASSWORD}` | Not reported as a secret |
| T6 | Scoring | Clean, documented file | Score ≥ 90, grade A |
| T7 | Tests generator | Spring service with constructor injection | JUnit 5 class with `@Mock` and `@InjectMocks`, balanced braces |
| T8 | Tests generator | Python module | Valid Python test file importing the module |
| T9 | Error explainer | Java NPE stack trace | Type NullPointerException, location `UserService.java:42` |
| T10 | Error explainer | React "Cannot read properties of undefined" | Location `src/UserList.jsx`, correct title |
| T11 | LLM parsing | Model reply wrapped in a code fence with a trailing comma | Parsed; severity "Major" normalized to "high" |
| T12 | LLM fallback | Model raises an error | Offline result returned with a warning |
| T13 | Storage | Zip with `node_modules`, a PNG and a lock file | Only source files kept; single top folder unwrapped |
| T14 | Storage | Zip entry `../../evil.java` | Rejected (zip-slip) |
| T15 | Storage | Read `../../../etc/passwd` | Rejected |
| T16 | GitHub | `https://github.com/o/r.git`, `o/r`, `.../tree/main` | Parsed as owner `o`, name `r` |
| T17 | Auth | Register, sign in, call `/auth/me` | 201, 200, correct email |
| T18 | Auth | Wrong password / no token | 401 with a clear message |
| T19 | Languages | `main.go`, `lib.rs`, `App.kt`, `Program.cs`, `script.ps1`, `Dockerfile`, `main.tf` | Detected as the right language with the right support level |
| T20 | Analyzer | Go ignored error, C# `async void`, Rust `unwrap()`, Kotlin `!!`, Ruby `system` with interpolation, `rm -rf "$VAR"/`, `curl \| bash`, Dockerfile `USER root`, Solidity `tx.origin`, Terraform `0.0.0.0/0` | Each reported by its language rule |
| T21 | Analyzer | Ruby and Lua files | Functions found by `def`/`function` … `end` matching |
| T22 | Fixer (offline) | Java with `==` on strings, a secret literal and an empty `InterruptedException` catch | `equals`, environment variable, interrupt restored |
| T22b | Fixer (offline) | JavaScript with `==`, `var` and `parseInt` without radix | `===`, `let`, radix added |
| T23 | Fixer (offline) | Python with bare except and a mutable default | Output still parses; both fixed |
| T24 | Fixer (offline) | Focus on one finding | Only that finding is changed |
| T25 | Fixer (model) | Model returns a truncated file | Rejected; offline result with a warning |
| T26 | Error explainer | Go panic, C# NullReferenceException, Rust borrow error, C segmentation fault | Correct error type and language |
| T27 | History | User A runs an action; user B lists, opens and deletes A's entry | B sees nothing; open and delete return 404 |

Run them with `pytest -q` in `ai-service` (T1–T12, T19–T26) and `mvn test` in `backend` (T13–T18, T27).

## 11. Results

The screenshots below were captured from the running application.

| Screen | |
| --- | --- |
| Dashboard | ![](screenshots/01-dashboard.png) |
| Project health overview | ![](screenshots/02-overview.png) |
| Code view with findings and copilot | ![](screenshots/03-code-copilot.png) |
| Findings list | ![](screenshots/04-findings.png) |
| Generated unit tests | ![](screenshots/05-tests.png) |
| Ask BugLens | ![](screenshots/06-ask.png) |
| Error explainer | ![](screenshots/07-error-explainer.png) |
| GitHub repository tracking | ![](screenshots/08-github.png) |
| Generated README | ![](screenshots/09-docs.png) |
| Settings and service status | ![](screenshots/10-settings.png) |
| Sign in | ![](screenshots/11-sign-in.png) |
| Fix it: corrected file as a diff | ![](screenshots/12-fix-it.png) |
| Fix applied, with undo | ![](screenshots/13-fix-applied.png) |
| Private history | ![](screenshots/14-history.png) |
| History entry opened | ![](screenshots/15-history-detail.png) |

## 12. Conclusion

BugLens shows that a single workspace can cover the everyday loop of understanding, fixing, testing and documenting
code. Combining deterministic static analysis with an optional language model gives results that are both explainable
(every score deduction and finding is traceable to a rule and a line) and insightful (the model finds logic errors
that rules cannot). The offline engine keeps the tool useful in classrooms and on machines without internet access or
paid API keys.

## 13. Future enhancements

* Pull-request integration: re-analyze on push and post review comments automatically.
* Open a pull request from an applied fix.
* Diff-aware review limited to changed lines.
* Embedding-based semantic search for very large repositories.
* Team workspaces with roles and shared findings.
* An IDE extension that shows BugLens findings inline.

## 14. References

1. T. J. McCabe, "A Complexity Measure," *IEEE Transactions on Software Engineering*, vol. SE-2, no. 4, 1976.
2. OWASP Foundation, *OWASP Top 10 Web Application Security Risks*.
3. Spring Boot reference documentation – https://docs.spring.io/spring-boot/
4. FastAPI documentation – https://fastapi.tiangolo.com/
5. React documentation – https://react.dev/
6. GitHub REST API documentation – https://docs.github.com/rest
7. Python `ast` module documentation – https://docs.python.org/3/library/ast.html
