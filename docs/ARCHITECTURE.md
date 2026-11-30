# BugLens architecture

## Components

```mermaid
flowchart TB
    subgraph Client
        UI[React SPA<br/>pages, workspace, charts]
    end
    subgraph Backend [Spring Boot API :8080]
        SEC[JWT filter + Spring Security]
        CTRL[REST controllers]
        SVC[Services<br/>Project, Storage, Analysis, Ai, Github, Dashboard]
        REPO[Spring Data JPA]
        AIC[AiClient]
        GHC[GithubClient]
    end
    subgraph AI [AI service :8000]
        API[FastAPI routes]
        STATIC[Static analyzer<br/>metrics, functions, rules]
        SERV[Services<br/>bugs, review, tests, docs, errors, chat]
        LLM[LLM client<br/>OpenAI-compatible, Anthropic, Gemini]
    end
    DB[(PostgreSQL / H2)]
    DISK[(Project files)]
    GH[GitHub REST API]
    MODEL[LLM provider]

    UI --> SEC --> CTRL --> SVC
    SVC --> REPO --> DB
    SVC --> DISK
    SVC --> AIC --> API
    SVC --> GHC --> GH
    API --> SERV --> STATIC
    SERV --> LLM --> MODEL
```

### Why two backends?

* **Java/Spring Boot** owns everything stateful: users, security, projects, files, history, GitHub.
* **Python/FastAPI** owns everything that analyzes code. Python has the best parsing (`ast`) and LLM tooling,
  and keeping it stateless means it can be scaled or swapped without touching user data.

The Spring backend reads files from disk and sends their content to the AI service; the AI service never touches
the database or the file system.

## Key flows

### Upload and analyze

```mermaid
sequenceDiagram
    participant U as Browser
    participant B as Spring Boot
    participant S as StorageService
    participant A as AI service
    U->>B: POST /api/projects/upload (zip)
    B->>S: extractZip (zip-slip check, skip node_modules/target/binaries, size limits)
    S-->>B: project root + indexed files
    B-->>U: 201 ProjectSummary
    U->>B: POST /api/projects/{id}/analyze
    B->>S: read every source file (≤ 300 KB each)
    B->>A: POST /analyze {files}
    A->>A: metrics + functions + rules + score
    A-->>B: report + issues (+ LLM summary if configured)
    B->>B: replace static issues, save AnalysisReport, update project score
    B-->>U: ReportDto
```

### File-level AI action (bugs / review / tests / docs)

1. The browser posts `{ path }` to `/api/projects/{id}/ai/{action}`.
2. Spring loads the file, calls the AI service, saves the JSON result in `ai_results`, and records an activity.
3. For bug scans, model findings (`source = "ai"`) replace earlier AI findings for that file in `code_issues`.

The AI service always runs the static analyzer first. Its findings are sent to the model as hints and are the
fallback whenever the model is not configured, unreachable, or returns unusable output.

### Fix it

1. The browser posts `{ path, issueIds?, instruction? }` to `/api/projects/{id}/ai/fix`. Nothing is written yet.
2. Spring reads the file (notebooks are converted to percent-format Python), loads the selected findings, and calls the
   AI service `/fix`.
3. With a model, the AI service asks for the whole corrected file plus a change list as JSON, then validates it: the
   rewrite must not be truncated, must not contain placeholders such as `// ... rest unchanged`, and must keep most of
   the original. A rejected rewrite falls back to the offline engine with a `warning`.
4. Without a model, the offline engine applies only mechanical, safe edits (secret literal → environment variable,
   `==` → `equals`/`===`, empty catch → restore interrupt or log, bare `except`, mutable defaults, `var` → `let`,
   `rm -rf "$VAR"` → `"${VAR:?}"`, …) and lists the rest under `remaining`.
5. The browser shows a line diff (Myers algorithm, `lib/diff.js`). **Apply** posts the text to `/files/apply`: Spring
   keeps a backup (`.buglens-backup` beside the project), writes the file, re-runs the analyzer on that one file,
   replaces its findings and updates the project's counts. **Undo** restores the backup the same way.
6. The proposal itself is saved to history as a `FIX` entry.

### Private history

Every AI result is a row in `ai_results` owned by a user: `ANALYSIS`, `FIX`, `BUGS`, `REVIEW`, `TESTS`, `DOCS`, `CHAT`,
`EXPLAIN_ERROR`. `HistoryText` derives a title and a one-line summary when the row is saved, so the History page can
list, search and filter without parsing payloads. Queries use JPA Specifications that always include
`user.id = :currentUser`; single rows are loaded with `findByIdAndUserId`, so a guessed id from another account
returns 404. Chat turns share a `threadId`, which is how Ask BugLens lists and reopens conversations. Deleting a
project clears `project_id` on its history rows but keeps them (with `project_name`), so the record of past work
survives. `HistoryIsolationTest` signs in two users and checks neither can list, open or delete the other's entries.

### Chat retrieval

`AiService.selectContext` scores every indexed file by keyword hits in the path and content, always includes the file
open in the code view, and sends the top six (truncated to a character budget) with the project tree.

## Static analysis engine

| Step | Details |
| --- | --- |
| Language detection | By extension and file name for 61 languages plus 7 data formats (`languages.py`). Each language has a support level: full (8), standard (28) or basic (25). |
| Line classification | Code / comment / blank, aware of block comments and of comment markers inside strings. |
| Function extraction | Python: `ast` (exact). Brace languages: signature patterns + brace matching. Ruby, Lua, Elixir and similar: `def`/`function` … `end` block matching. |
| Complexity | McCabe: 1 + decision points (`if`, loops, `case`, `catch`, `&&`, `\|\|`, ternary). Nesting depth per function. |
| Rules | 62 regex rules across languages (some read string contents, e.g. SQL concatenation; the rest ignore text inside strings), Python AST checks, and structural checks (empty catch, await in loop, string `+=` in loop). |
| Score | `100 − issues − complexity − comments − large files`, with the issue penalty `55·(1 − e^(−density/50))` where density = weighted findings per KLOC (critical 10, high 5, medium 2, low 0.5). Any critical finding caps the score at 69 (grade D). |

## Data model

```mermaid
erDiagram
    USERS ||--o{ PROJECTS : owns
    USERS ||--o{ TRACKED_REPOS : tracks
    USERS ||--o{ AI_RESULTS : creates
    PROJECTS ||--o{ PROJECT_FILES : contains
    PROJECTS ||--o{ ANALYSIS_REPORTS : has
    PROJECTS ||--o{ CODE_ISSUES : has
    PROJECTS ||--o{ AI_RESULTS : has

    USERS { bigint id PK
            string name
            string email UK
            string password_hash
            timestamp created_at }
    PROJECTS { bigint id PK
               bigint owner_id FK
               string name
               string source "UPLOAD | GITHUB"
               string repo_url
               string branch
               string storage_path
               int file_count
               bigint total_lines
               string primary_language
               double quality_score
               string grade
               int issue_count
               timestamp last_analyzed_at }
    PROJECT_FILES { bigint id PK
                    bigint project_id FK
                    string path
                    string language
                    bigint size_bytes
                    int lines }
    ANALYSIS_REPORTS { bigint id PK
                       bigint project_id FK
                       double quality_score
                       string grade
                       text summary
                       text metrics_json
                       text languages_json
                       text hotspots_json
                       timestamp created_at }
    CODE_ISSUES { bigint id PK
                  bigint project_id FK
                  string path
                  int line
                  string severity
                  string category
                  string rule
                  string title
                  string source "static | ai" }
    AI_RESULTS { bigint id PK
                 bigint user_id FK
                 bigint project_id FK "nullable: kept after project deletion"
                 string project_name
                 string type "ANALYSIS | FIX | BUGS | REVIEW | TESTS | DOCS | CHAT | EXPLAIN_ERROR"
                 string path
                 string thread_id
                 string title
                 string summary
                 string provider
                 text payload_json
                 timestamp created_at }
    TRACKED_REPOS { bigint id PK
                    bigint owner_id FK
                    string full_name
                    int stars
                    int forks
                    int open_issues
                    int open_pulls
                    text snapshot_json }
    ACTIVITIES { bigint id PK
                 bigint user_id
                 string type
                 string message
                 timestamp created_at }
```

## Security

* Passwords hashed with BCrypt; stateless JWT (HS256) with configurable expiry.
* Every project, file, issue, repository and history query is scoped to the signed-in user (`findByIdAndOwnerId`,
  `findByIdAndUserId`). History is private per account and covered by `HistoryIsolationTest`.
* Applying a fix writes only inside the project folder, keeps a backup for undo, and refuses notebooks.
* Zip extraction rejects path traversal (zip-slip), skips binaries, and enforces per-file, file-count and total-size limits.
* File reads are confined to the project folder.
* Model output is rendered as sanitized Markdown (DOMPurify); raw HTML from the model is shown as text.
* CORS is restricted to configured origins; in Docker the frontend proxies `/api`, so the browser sees one origin.

## Configuration reference

| Variable | Service | Default | Purpose |
| --- | --- | --- | --- |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | backend | H2 file `./data/buglens` | Database |
| `JWT_SECRET` | backend | dev value | Token signing key (≥ 32 chars) |
| `AI_SERVICE_URL` | backend | `http://localhost:8000` | AI service location |
| `GITHUB_TOKEN` | backend | – | GitHub rate limit and private repos |
| `STORAGE_ROOT` | backend | `./data/projects` | Where project files are kept |
| `CORS_ORIGINS` | backend, ai | localhost dev ports | Allowed browser origins |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL` | ai | `offline` | Language model |
| `MAX_CONTEXT_CHARS`, `MAX_FILE_CHARS` | ai | 60000 / 40000 | How much code is sent to the model |
| `VITE_API_URL`, `VITE_DEMO_MODE` | frontend | `/api`, `false` | API base and demo mode |
