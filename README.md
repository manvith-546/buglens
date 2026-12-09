# BugLens – AI Developer Workspace

BugLens is an AI-powered workspace for software developers. Upload a project (or import it from GitHub) and BugLens
gives it a **health score**, lists **bugs and security issues with exact line numbers**, **fixes them with one click**
(shown as a reviewable diff, with undo), **reviews code quality**, **writes unit tests and documentation**,
**explains error messages**, answers questions about the code, and **tracks GitHub repositories**.

It reads **50+ programming languages** (61 counting markup and infrastructure files), and every user has a
**private history** of everything they ran.

**▶ Live demo:** https://manvith-546.github.io/buglens/ (opens in Chrome or any browser; runs entirely in the
browser on sample projects; create your own account or press **Open the sample workspace**)

**Stack:** Java 17 · Spring Boot 3 · Python 3.11+ · FastAPI · React 19 · GitHub REST API · any LLM (Groq, Ollama, OpenAI, Anthropic, Gemini)

![Dashboard](docs/screenshots/01-dashboard.png)

---

## Features

| Feature | What it does |
| --- | --- |
| **Upload & analyze projects** | Upload a `.zip` or import any GitHub repository. Dependencies, build output and binaries are skipped automatically. A full static analysis runs in seconds. |
| **Health score** | A 0–100 quality score and A–F grade from findings per 1,000 lines, function complexity, comment density and file size. Critical findings cap the grade. Score history shows the trend. |
| **Find bugs** | 60+ static rules (SQL injection, hard-coded secrets, empty catch blocks, `==` on strings, mutable defaults, unsafe `eval`, `unwrap()` in Rust, `!!` in Kotlin, `rm -rf "$VAR"/` in shell scripts, `tx.origin` in Solidity, containers running as root…) plus Python AST checks and an LLM pass that finds logic bugs such as non-idempotent retries. |
| **Fix it** | One button in the copilot, on every inline finding and on every row of the Findings table. BugLens returns the corrected file as a side-by-side or unified diff with a list of what changed and what still needs a manual change. **Apply to project** saves it (a backup is kept, so **Undo** restores the previous version) and re-analyzes the file; you can also download or copy it. Without a model, a safe offline engine fixes common findings (secrets to environment variables, `==` to `equals` or `===`, empty catches, bare `except`, mutable defaults, `var` to `let`, `parseInt` radix, `gets`, unguarded `rm -rf`…). With a model, the whole file is rewritten and validated before it is shown. |
| **Private history** | Every analysis, fix, bug scan, review, test suite, document, question and error explanation is saved to the signed-in user only. The History page groups it by day, filters by kind and project, searches titles and answers, opens any entry in full, and can remove one entry or clear everything. History survives deleting the project. |
| **50+ languages** | Full support (rules, functions, complexity, tests, auto-fixes) for Java, Kotlin, C#, Go, Rust, Python, JavaScript and TypeScript; standard support for 28 more including C, C++, PHP, Ruby, Swift, Dart, Scala, SQL, Shell, PowerShell, Lua, Elixir, Solidity, Terraform and Dockerfiles; basic support (line counts, comments, secrets, TODOs) for 25 more such as Haskell, OCaml, Erlang, Fortran, COBOL and VHDL. Jupyter notebooks are read as Python. |
| **Explain errors** | Paste a stack trace from Java, Spring, Python, JavaScript/Node, TypeScript, C#/.NET, Go, Rust, Kotlin, Swift, PHP, Ruby, C/C++ or SQL. BugLens finds the failing file and line, explains the root cause, and gives numbered fix steps and corrected code (51 built-in error patterns work offline). |
| **Generate documentation** | Per-file API docs and a project README built from the folder structure and key files. |
| **Review code quality** | Scores for readability, maintainability, reliability, security and performance, with line comments and strengths. |
| **Generate unit tests** | JUnit 5 + Mockito, pytest, Jest, Go `testing`, xUnit, Kotlin JUnit 5 and Rust `#[test]` files, with mocks for injected dependencies. |
| **Track GitHub repositories** | Stars, forks, 12-week commit activity, recent commits, open PRs, issues with labels, languages and contributors. |
| **Ask BugLens** | Chat about the project. Relevant files are retrieved automatically and answers cite `file:line`. Conversations are saved per project; reopen or delete them from the sidebar. |
| **Accounts** | Email and password sign-in with JWT. Change your name and password in Settings. Projects, files, findings and history are scoped to the account, so two people on one server never see each other's work. |
| **Works offline** | With no API key, every feature still works using the static engine, test scaffolds and a built-in error knowledge base. Connecting a model upgrades the results. |

## Screenshots

| | |
| --- | --- |
| ![Fix it](docs/screenshots/12-fix-it.png) | ![History](docs/screenshots/14-history.png) |
| **Fix it**: the corrected file as a diff, with Apply, Undo, Download | **History**: everything you ran, private to your account |
| ![Overview](docs/screenshots/02-overview.png) | ![Code + Copilot](docs/screenshots/03-code-copilot.png) |
| Project health overview | Code view with inline findings and the AI copilot |
| ![Findings](docs/screenshots/04-findings.png) | ![Tests](docs/screenshots/05-tests.png) |
| Findings, filterable by severity, category and source | Generated JUnit 5 tests |
| ![Error explainer](docs/screenshots/07-error-explainer.png) | ![GitHub](docs/screenshots/08-github.png) |
| Error explainer | GitHub repository tracking |
| ![Ask](docs/screenshots/06-ask.png) | ![History detail](docs/screenshots/15-history-detail.png) |
| Saved conversations in Ask BugLens | Any history entry opens in full |

---

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>React 19 + Vite] -- "REST /api (JWT)" --> B[Spring Boot API<br/>Java 17]
    B -- JPA --> DB[(PostgreSQL / H2)]
    B -- "source files" --> FS[(Project storage<br/>on disk)]
    B -- "REST JSON" --> AI[AI Service<br/>Python FastAPI]
    B -- "REST v3" --> GH[GitHub API]
    AI --> SA[Static analyzer<br/>AST + rules + metrics]
    AI -- optional --> LLM[LLM provider<br/>Groq / Ollama / OpenAI / Anthropic / Gemini]
```

* **Frontend** – React single-page app. Talks only to the Spring Boot API.
* **Backend (Spring Boot)** – authentication (JWT), users, projects, zip extraction, GitHub import and tracking,
  persistence of findings/reports/history, and orchestration of the AI service.
* **AI service (FastAPI)** – the static analysis engine and every LLM prompt. Stateless; returns JSON.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · API reference: [docs/API.md](docs/API.md) ·
Project report: [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md)

---

## Quick start

BugLens has three parts that run together: the **AI service** (Python, port 8000), the **backend** (Java, port 8080,
stores accounts, projects and history) and the **web app** (React, port 5173). Sign-in only works while the backend is
running; if it is not, the sign-in page says so and offers the demo instead.

### Easiest – one double-click

| You have | Run | What it does |
| --- | --- | --- |
| Windows | `start-windows.bat` | Checks for Java 17+, Python 3.11+ and Node.js 20+ (and tells you where to get any that are missing), downloads Maven if needed, opens one window per part, waits until the backend is ready and opens http://localhost:5173. |
| macOS / Linux | `./start.sh` | The same, with logs in `.logs/`. Ctrl+C stops everything. |
| Only Node.js | `start-demo-windows.bat`, or `cd frontend && npm install && npm run dev:demo` | The full interface on sample projects, running in the browser. No Java, Python or database. |

The first start downloads libraries and takes 5–10 minutes; later starts take under a minute. Keep the windows open
while you use BugLens.

### Option A – Docker (everything in one command)

```bash
cp .env.example .env          # optional: add LLM_PROVIDER / LLM_API_KEY / GITHUB_TOKEN
docker compose up --build
```

Open **http://localhost:3000**, create an account, and upload a project.

### Option B – Run locally (three terminals)

Prerequisites: **Java 17+**, **Maven 3.9+**, **Python 3.11+**, **Node.js 20+**.

**1. AI service** (port 8000)

```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # optional: choose an LLM provider
uvicorn app.main:app --reload --port 8000
```

**2. Backend** (port 8080) – uses an H2 file database by default, no setup needed

```bash
cd backend
mvn spring-boot:run
```

Swagger UI: http://localhost:8080/swagger-ui.html

**3. Frontend** (port 5173)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**.

### Option C – UI demo with no backend

```bash
cd frontend
npm install
npm run dev:demo
```

Runs the full interface on built-in sample projects. Useful for presentations. The demo has real sign-in: create
your own account (it starts empty and only you see its projects and history) or press **Open the sample workspace**
(`asha@northwind.dev` / `demo1234`). Demo accounts and work live in the browser tab until you reload it.

---

## Connect a language model (optional)

Set these in `ai-service/.env` (local) or the root `.env` (Docker), then restart the AI service.

| Provider | `LLM_PROVIDER` | Key needed | Default model |
| --- | --- | --- | --- |
| Offline (default) | `offline` | No | – |
| Groq (free tier, fast) | `groq` | Yes – console.groq.com | `llama-3.3-70b-versatile` |
| Ollama (local, free) | `ollama` | No – `ollama pull qwen2.5-coder:7b` | `qwen2.5-coder:7b` |
| OpenAI | `openai` | Yes | `gpt-4o-mini` |
| OpenRouter | `openrouter` | Yes | `meta-llama/llama-3.3-70b-instruct` |
| Anthropic | `anthropic` | Yes | `claude-haiku-5-5` |
| Google Gemini | `gemini` | Yes | `gemini-2.5-flash` |

Override the model with `LLM_MODEL` and the endpoint with `LLM_BASE_URL` (any OpenAI-compatible server works).
Model names change over time; check your provider's model list if a default is rejected.

## GitHub token (optional)

Without a token, GitHub allows 60 requests per hour and public repositories only. Create a fine-grained token with
read-only repository access and set `GITHUB_TOKEN` for the backend.

---

## Project structure

```
buglens/
├── frontend/                  React 19 + Vite
│   └── src/
│       ├── api/               API client, endpoints, demo-mode data
│       ├── components/        layout, charts (health gauge), workspace (tree, code viewer, copilot, Fix it sheet, diff), ui
│       ├── context/           auth and toast providers
│       ├── hooks/             data loading, count-up readouts, sliding tab indicator
│       ├── lib/               formatting, syntax highlighting (60 grammars), markdown, line diff
│       ├── pages/             dashboard, projects, workspace tabs, history, error explainer, GitHub, settings
│       └── styles/            design tokens, components, layout, workspace, flow (motion)
├── backend/                   Spring Boot 3 (Java 17)
│   └── src/main/java/com/buglens/
│       ├── config/            security, CORS, HTTP clients, OpenAPI
│       ├── security/          JWT service and filter
│       ├── domain/            JPA entities
│       ├── repository/        Spring Data repositories
│       ├── service/           projects, storage, analysis, AI, fixes, history, GitHub, dashboard
│       ├── ai/                client for the Python AI service
│       ├── github/            GitHub REST client
│       ├── web/               REST controllers
│       └── exception/         error handling
├── ai-service/                Python FastAPI
│   ├── app/
│   │   ├── analysis/          static analyzer, rules, Python AST checks
│   │   ├── languages.py       61 languages: detection, support level, comment syntax, test frameworks
│   │   ├── services/          bugs, review, tests, docs, errors, chat, fixer, analysis
│   │   ├── llm.py             provider-agnostic LLM client
│   │   └── prompts.py         prompt templates
│   └── tests/                 pytest suite
├── docs/                      architecture, API reference, project report, screenshots
└── docker-compose.yml
```

## Tests

```bash
cd ai-service && pytest -q          # analyzer, languages, offline fixer, error patterns, model-output parsing (67 tests)
cd backend && mvn test              # zip safety, GitHub URL parsing, auth flow, history privacy between users
cd frontend && node e2e/demo.e2e.mjs # click test: 62 steps over sign-in, accounts, every page and button (see the file header)
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Top bar shows **AI service offline** | Start the AI service on port 8000, or set `AI_SERVICE_URL` for the backend. |
| **Offline engine** label | No model is configured. Set `LLM_PROVIDER` and `LLM_API_KEY` (see above). |
| `Port 8080 already in use` | Stop the other process or run `mvn spring-boot:run -Dspring-boot.run.arguments=--server.port=8081` and update `vite.config.js`. |
| GitHub import says rate limit reached | Set `GITHUB_TOKEN`. |
| Upload rejected as too large | Zip only source code; remove `node_modules`, `target`, `build`, `.git`. |
| Sign-in page says **The BugLens server is not running** | The web app is up but the backend is not. Start it with `start-windows.bat` / `./start.sh`, or `cd backend && mvn spring-boot:run`, wait for `Started BugLensApplication`, then reload. Or press **Explore the demo instead**. |
| `start-windows.bat` says something is missing | Install it from the link it prints, close the window, and run the script again (new installs only show up in new windows). |
| Backend window shows `Port 8080 was already in use` | Another program uses the port. Close it, or start the backend with `set PORT=8081` and change the proxy target in `frontend/vite.config.js`. |
| Login works but every call is 401 after restart | `JWT_SECRET` changed – sign in again. |
| Copy buttons say the browser blocked copying | Embedded browsers can refuse clipboard access. Select the text and press Ctrl+C. |
| **Apply to project** is missing for a notebook | Notebooks are shown and fixed as Python but not rewritten in place. Use **Download** for the fixed script. |
| Fix it says "No automatic changes" | The offline engine only makes changes that are safe without understanding the code. Connect a model for a full rewrite, or follow the suggestion on each finding. |

## Roadmap

* Webhooks to re-analyze on every push and comment on pull requests
* Diff-based review of a pull request instead of whole files
* Open a pull request with an applied fix straight from the Fix it sheet
* Team workspaces with shared projects
* Embedding-based retrieval for very large repositories
* VS Code extension that shows BugLens findings inline

## License

Copyright © 2026 Manvith ([manvith-546](https://github.com/manvith-546)). **All rights reserved.**

This is not open-source software. You may look at it here on GitHub, but you may not copy, modify, redistribute,
host or reuse any part of it, or submit it as your own project or coursework, without written permission.
See [LICENSE](LICENSE). To ask for permission, open an issue.
