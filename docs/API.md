# BugLens REST API

Base URL: `http://localhost:8080/api` · Interactive docs: `http://localhost:8080/swagger-ui.html`

All endpoints except `/auth/register`, `/auth/login` and `/system/status` need `Authorization: Bearer <token>`.
Errors always look like:

```json
{ "status": 404, "error": "Not Found", "message": "Project was not found.", "timestamp": "2026-11-17T12:00:00Z" }
```

## Auth

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/register` | `{ name, email, password }` | `201 { token, user }` |
| POST | `/auth/login` | `{ email, password }` | `{ token, user }` |
| GET | `/auth/me` | – | `{ id, name, email, createdAt }` |
| PUT | `/auth/me` | `{ name }` | `User` |
| PUT | `/auth/password` | `{ currentPassword, newPassword }` (8+ characters) | `204` |

## Dashboard

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/dashboard` | `{ stats, severity, recentProjects, repos, activity }` |

## Projects

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/projects` | – | `ProjectSummary[]` |
| POST | `/projects/upload` | multipart: `file` (.zip), `name?`, `description?` | `201 ProjectSummary` |
| POST | `/projects/import` | `{ repo: "owner/name" or URL, branch?, name? }` | `201 ProjectSummary` |
| GET | `/projects/{id}` | – | `{ project, latestReport, history[] }` |
| DELETE | `/projects/{id}` | – | `204` |
| GET | `/projects/{id}/tree` | – | `TreeNode` (dirs first, issue counts) |
| GET | `/projects/{id}/file` | `?path=src/App.java` | `{ path, language, content, lines, size, issues[], canUndo, notebook }` |
| POST | `/projects/{id}/files/apply` | `{ path, content }` | `{ file, canUndo, findingsBefore, findingsAfter }` – saves a backup, writes the file, re-analyzes it |
| POST | `/projects/{id}/files/undo` | `{ path }` | same as apply – restores the backup |
| GET | `/projects/{id}/issues` | `?severity=&category=&q=` | `Issue[]` sorted by severity |
| POST | `/projects/{id}/analyze` | – | `ReportDto` |
| GET | `/projects/{id}/report` | – | latest `ReportDto` |

`ProjectSummary`

```json
{
  "id": 1, "name": "payments-api", "description": "…", "source": "GITHUB",
  "repoUrl": "https://github.com/northwind/payments-api", "branch": "main",
  "fileCount": 13, "totalLines": 367, "primaryLanguage": "Java",
  "languages": [{ "name": "Java", "lines": 325 }],
  "qualityScore": 61.2, "grade": "D", "issueCount": 19,
  "lastAnalyzedAt": "…", "createdAt": "…", "updatedAt": "…"
}
```

`ReportDto`

```json
{
  "id": 7, "projectId": 1, "qualityScore": 61.2, "grade": "D",
  "summary": "…", "provider": "Groq (llama-3.3-70b-versatile)", "issueCount": 14,
  "metrics": { "files": 13, "codeFiles": 10, "loc": 267, "commentLines": 8, "functions": 33,
               "avgComplexity": 1.7, "maxComplexity": 14, "maxComplexityAt": "…/PaymentService.java:29 (processPayment)",
               "commentRatio": 0.029, "largeFiles": 0 },
  "languages": [{ "name": "Java", "key": "java", "files": 10, "loc": 267, "percent": 100.0 }],
  "hotspots": [{ "path": "…", "language": "java", "issues": 9, "loc": 69, "complexity": 14, "score": 26.3 }],
  "severityCounts": { "critical": 2, "high": 2, "medium": 4, "low": 6 },
  "categoryCounts": { "security": 3, "bug": 4 },
  "scoreBreakdown": { "issues": -30.8, "complexity": 0, "documentation": -8, "fileSize": 0, "criticalGate": 0 },
  "createdAt": "…"
}
```

`Issue`

```json
{ "id": 42, "path": "src/…/PaymentService.java", "line": 65, "endLine": null,
  "severity": "high", "category": "security", "rule": "SEC003",
  "title": "SQL built from string concatenation", "message": "…", "suggestion": "…", "source": "static" }
```

## AI actions

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/projects/{id}/ai/bugs` | `{ path }` | `{ summary, issues[], provider, warning? }` |
| POST | `/projects/{id}/ai/review` | `{ path }` | `{ score, grade, summary, categories[], comments[], strengths[], provider }` |
| POST | `/projects/{id}/ai/tests` | `{ path, framework? }` | `{ framework, language, fileName, code, cases, notes[], provider }` |
| POST | `/projects/{id}/ai/docs` | `{ scope: "file" \| "project", path? }` | `{ title, markdown, provider }` |
| POST | `/projects/{id}/ai/fix` | `{ path, issueIds?, instruction? }` | `{ path, language, fixedCode, summary, changes: [{ line, title, description }], remaining[], changed, provider, warning? }` |
| POST | `/projects/{id}/ai/chat` | `{ messages: [{ role, content }], activePath?, threadId? }` | `{ reply, sources[], provider, threadId }` |
| GET | `/projects/{id}/ai/chat/threads` | – | `[{ threadId, title, messages, lastAt }]` |
| GET | `/ai/chat/threads/{threadId}` | – | `[{ id, question, answer, createdAt }]` |
| DELETE | `/ai/chat/threads/{threadId}` | – | `204` |
| GET | `/projects/{id}/ai/history` | `?type=BUGS\|REVIEW\|TESTS\|DOCS` | `AiResult[]` |
| POST | `/ai/explain-error` | `{ error, code?, language? }` | `{ title, summary, errorType, language, location, rootCause, explanation, fixSteps[], fixedCode?, confidence, provider }` |
| GET | `/ai/explain-error/history` | – | `AiResult[]` |

`ai/fix` never changes files; it only returns the proposal. `apply` is the only call that writes. Notebooks (`.ipynb`)
are fixed as Python text and must be downloaded; `apply` refuses them.

## History (private to the signed-in user)

| Method | Path | Query | Returns |
| --- | --- | --- | --- |
| GET | `/history` | `type?` (`ANALYSIS`, `FIX`, `BUGS`, `REVIEW`, `TESTS`, `DOCS`, `CHAT`, `EXPLAIN_ERROR`), `projectId?`, `q?`, `page=0`, `size=25` | `{ items: [{ id, type, projectId, projectName, path, threadId, title, summary, provider, createdAt }], page, size, total, hasMore, counts{} }` |
| GET | `/history/{id}` | – | `{ item, payload }` – the full saved result |
| DELETE | `/history/{id}` | – | `204` |
| DELETE | `/history` | `type?` | `204` – clears everything, or one kind |

Every query is filtered by the user id taken from the JWT, so another user's id returns `404`. Deleting a project keeps
its history entries (the project link is cleared, the name is kept).

`provider` says who produced the answer, e.g. `"Groq (llama-3.3-70b-versatile)"` or `"Offline engine (static analysis)"`.
`warning` is set when the model failed and the result fell back to the offline engine.

## GitHub tracking

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/github/repos` | – | `RepoSummary[]` |
| POST | `/github/repos` | `{ repo }` | `201 RepoDetail` |
| GET | `/github/repos/{id}` | – | `RepoDetail` |
| POST | `/github/repos/{id}/sync` | – | `RepoDetail` |
| DELETE | `/github/repos/{id}` | – | `204` |

`RepoDetail` = `{ repo: RepoSummary, commits[], pulls[], issues[], languages{}, contributors[] }`, where
`RepoSummary.weeklyCommits` holds 12 weekly commit counts, oldest first.

## System

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/system/status` | `{ backend, ai: { status, llmEnabled, provider, model, label, url }, github: { tokenConfigured, rateLimit, rateRemaining } }` |

---

## AI service (internal, port 8000)

Called only by the Spring backend. JSON uses camelCase. Docs at `http://localhost:8000/docs`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Provider, model and whether a model is enabled |
| POST | `/analyze` | `{ projectName, files: [{ path, language, content }] }` → full report |
| POST | `/bugs` · `/review` · `/tests` | `{ path, language?, content, projectName?, framework? }` |
| POST | `/generate-docs` | `{ scope, projectName, path?, content?, files[], tree[] }` |
| POST | `/explain-error` | `{ error, code?, language? }` |
| POST | `/fix` | `{ path, language?, content, projectName?, issues[], instruction? }` → `{ fixedCode, summary, changes[], remaining[], changed, provider, warning? }` |
| POST | `/chat` | `{ projectName, messages[], contextFiles[], tree[], activePath? }` |
