"""Bug finder for a single file."""
from __future__ import annotations

from collections import Counter

from app.llm import LLMClient
from app.prompts import BUGS
from app.schemas import BugsResponse, FileRequest, Issue
from app.services.common import (
    ask_json, fallback_warning, issues_from_static, norm_category, norm_severity, numbered,
    static_hints, static_report, to_int,
)

BUG_CATEGORIES = {"bug", "security", "performance"}


def _offline_summary(issues: list[Issue]) -> str:
    if not issues:
        return "No defects matched the static rules for this file. Connect a language model for a deeper semantic review."
    counts = Counter(i.severity for i in issues)
    worst = issues[0]
    return (
        f"Found {len(issues)} potential defect(s): "
        + ", ".join(f"{counts[s]} {s}" for s in ("critical", "high", "medium", "low") if counts[s])
        + f". Start with “{worst.title}” on line {worst.line}."
    )


async def find_bugs(req: FileRequest, llm: LLMClient) -> BugsResponse:
    report = static_report(req.path, req.language, req.content)
    static = sorted(
        (i for i in issues_from_static(report) if i.category in BUG_CATEGORIES),
        key=lambda i: ("critical", "high", "medium", "low").index(i.severity),
    )
    if not llm.enabled:
        return BugsResponse(summary=_offline_summary(static), issues=static, provider=llm.label)

    prompt = BUGS.format(language=report.language, path=req.path, code=numbered(req.content),
                         static_hints=static_hints(report))
    try:
        data = await ask_json(llm, prompt)
        issues = []
        for raw in data.get("issues", [])[:15]:
            if not isinstance(raw, dict) or not raw.get("title"):
                continue
            issues.append(Issue(
                path=req.path, line=to_int(raw.get("line")),
                end_line=to_int(raw.get("endLine"), 0) or None,
                severity=norm_severity(raw.get("severity")), category=norm_category(raw.get("category")),
                rule="AI", title=str(raw.get("title"))[:160], message=str(raw.get("message", "")),
                suggestion=str(raw.get("suggestion", "")), source="ai",
            ))
        # Keep static security findings the model may have skipped — they are cheap and precise.
        seen = {(i.line, i.category) for i in issues}
        issues += [i for i in static if i.category == "security" and (i.line, i.category) not in seen]
        return BugsResponse(summary=str(data.get("summary") or _offline_summary(issues)), issues=issues,
                            provider=llm.label)
    except Exception as exc:
        return BugsResponse(summary=_offline_summary(static), issues=static, provider="Offline engine (static analysis)",
                            warning=fallback_warning(exc))
