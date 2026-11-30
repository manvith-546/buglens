"""Shared helpers for the AI services."""
from __future__ import annotations

import logging

from app.analysis.static_analyzer import FileReport, analyze_file
from app.config import get_settings
from app.json_utils import extract_json, number_lines
from app.llm import LLMClient, LLMError
from app.prompts import SYSTEM
from app.schemas import Issue

log = logging.getLogger("buglens.services")

SEVERITIES = {"critical", "high", "medium", "low"}
SEVERITY_ALIASES = {"blocker": "critical", "major": "high", "error": "high", "warning": "medium",
                    "minor": "low", "info": "low", "trivial": "low", "moderate": "medium"}
CATEGORIES = {"bug", "security", "performance", "maintainability", "style"}


def norm_severity(value: str | None, default: str = "medium") -> str:
    v = (value or "").strip().lower()
    if v in SEVERITIES:
        return v
    return SEVERITY_ALIASES.get(v, default)


def norm_category(value: str | None) -> str:
    v = (value or "").strip().lower()
    return v if v in CATEGORIES else "bug"


def to_int(value, default: int = 1) -> int:
    try:
        return max(1, int(value))
    except (TypeError, ValueError):
        return default


def static_report(path: str, language: str | None, content: str) -> FileReport:
    return analyze_file(path, language, content)


def static_hints(report: FileReport, limit: int = 15) -> str:
    if not report.issues:
        return "(none)"
    return "\n".join(
        f"- line {i['line']}: [{i['severity']}] {i['title']} — {i['message']}" for i in report.issues[:limit]
    )


def numbered(content: str) -> str:
    return number_lines(content, get_settings().max_file_chars)


def issues_from_static(report: FileReport) -> list[Issue]:
    return [Issue(**i) for i in report.issues]


async def ask_json(llm: LLMClient, prompt: str, *, max_tokens: int = 4096) -> dict:
    """Call the model and parse JSON, retrying once with a stricter reminder."""
    text = await llm.complete(SYSTEM, prompt, json_mode=True, max_tokens=max_tokens)
    try:
        data = extract_json(text)
    except ValueError:
        log.warning("Model returned non-JSON, retrying once")
        text = await llm.complete(SYSTEM, prompt + "\n\nReturn ONLY the JSON object.", json_mode=True,
                                  max_tokens=max_tokens)
        data = extract_json(text)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    return data


def fallback_warning(exc: Exception) -> str:
    if isinstance(exc, LLMError):
        return f"The language model was unavailable, so this result comes from static analysis. ({exc})"
    return f"The model's answer could not be parsed, so this result comes from static analysis. ({exc})"


def format_files(files, budget: int) -> str:
    """Render files as fenced blocks until the character budget runs out."""
    chunks, used = [], 0
    for f in files:
        remaining = budget - used
        if remaining < 400:
            break
        body = f.content if len(f.content) <= remaining - 100 else f.content[: remaining - 140] + "\n... (truncated)"
        block = f"### {f.path}\n```{f.language or ''}\n{body}\n```"
        chunks.append(block)
        used += len(block)
    return "\n\n".join(chunks) or "(no files)"
