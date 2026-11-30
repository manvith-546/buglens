"""Prompt templates. Each prompt asks for a strict JSON shape so results render reliably."""

SYSTEM = (
    "You are BugLens, a principal software engineer who reviews code for a living. "
    "You are precise, practical, and never invent APIs, files, or line numbers. "
    "When asked for JSON you return only valid JSON with no commentary and no markdown fences."
)

BUGS = """Find real defects in this {language} file: logic errors, unhandled edge cases, null/None
dereferences, resource leaks, race conditions, injection risks, and wrong API usage.
Do not report style nitpicks. Report at most 12 findings, most severe first.

The static analyzer already flagged these (confirm, refine, or drop them):
{static_hints}

File: {path}
{code}

Return JSON:
{{"summary": "2 sentences on the overall reliability of this file",
  "issues": [{{"line": 12, "endLine": 14, "severity": "critical|high|medium|low",
              "category": "bug|security|performance|maintainability",
              "title": "short title", "message": "what goes wrong and when",
              "suggestion": "concrete fix, may include a short code snippet"}}]}}"""

REVIEW = """Review this {language} file like a senior engineer doing a pull request review.
Score each category 0-100: Readability, Maintainability, Reliability, Security, Performance.
Give at most 10 line comments, each actionable. Name 2-4 genuine strengths.

Static analysis hints:
{static_hints}

File: {path}
{code}

Return JSON:
{{"score": 0-100, "summary": "3 sentences: overall verdict, biggest risk, best next step",
  "categories": [{{"name": "Readability", "score": 80, "note": "one sentence"}}],
  "comments": [{{"line": 10, "severity": "critical|high|medium|low", "title": "short",
                "message": "why it matters", "suggestion": "how to fix"}}],
  "strengths": ["..."]}}"""

TESTS = """Write a complete, runnable unit test file for this {language} code using {framework}.
Cover the happy path, edge cases (empty, null/None, boundaries), and error paths.
Mock external dependencies (databases, HTTP, file system). Use descriptive test names
and Arrange/Act/Assert structure. Import the code under test correctly based on its path.

File: {path}
{code}

Return JSON:
{{"framework": "{framework}", "fileName": "suggested test file name with extension",
  "code": "the full test file", "cases": 7,
  "notes": ["setup notes, e.g. dependencies to add"]}}"""

DOCS_FILE = """Write developer documentation in Markdown for this {language} file.
Sections: a one-paragraph overview, "Responsibilities", "Public API" (each class/function with
parameters, return value, and exceptions), "Usage" with a short example, "Dependencies",
and "Notes" for edge cases or gotchas. Be accurate to the code; do not invent behaviour.

File: {path}
{code}

Return only the Markdown."""

DOCS_PROJECT = """Write a high-quality README.md for the project "{project_name}".
Include: title and one-line description, Overview, Features, Tech stack, Project structure
(a short tree of the important folders), Getting started (prerequisites, install, configure, run),
Configuration (environment variables you can see in the code), API endpoints if any are visible,
Testing, and Contributing. Base every statement on the files below; mark guesses clearly.

File tree:
{tree}

Key files:
{files}

Return only the Markdown."""

EXPLAIN_ERROR = """A developer hit this error. Explain it clearly to a mid-level developer, find the
root cause, and give a concrete fix.

Error / stack trace:
{error}

{code_block}

Return JSON:
{{"title": "short name of the problem", "summary": "one sentence in plain language",
  "errorType": "exception or error class", "language": "{language}",
  "location": {{"file": "file from the trace or null", "line": 42}},
  "rootCause": "2-3 sentences", "explanation": "markdown: what the runtime was doing and why it failed",
  "fixSteps": ["step 1", "step 2"], "fixedCode": "corrected snippet or null",
  "confidence": "high|medium|low"}}"""

PROJECT_SUMMARY = """Write a 3-4 sentence executive summary of this codebase health report for an
engineering lead. Mention the score, the most serious risk, where it lives, and the first thing to fix.
Plain prose, no bullet points, no headings.

Project: {project_name}
Metrics: {metrics}
Top findings:
{findings}"""

CHAT_SYSTEM = """You are BugLens, an AI pair programmer embedded in the developer's workspace for
the project "{project_name}". Answer using the project files provided. Cite files as `path:line`
when you reference code. If the answer is not in the provided files, say what you would need.
Use Markdown with fenced code blocks.

Project file tree (truncated):
{tree}

Relevant files:
{files}"""

FIX = """Fix the problems in this {language} file and return the COMPLETE corrected file.

Rules:
- Fix every finding listed below that is a real problem. Also fix any other clear bug you notice.
- Keep behaviour the same except where the finding requires a change. Keep the existing style, names and comments.
- Do not leave placeholders such as "..." or "rest of the code unchanged" — return every line of the file.
- Move hard-coded secrets to environment variables or configuration.
{instruction}
Findings:
{findings}

File: {path}
```{language}
{code}
```

Return JSON:
{{"summary": "2 sentences describing what you changed",
  "changes": [{{"line": 12, "title": "short title", "description": "what changed and why"}}],
  "fixedCode": "the complete corrected file"}}"""
