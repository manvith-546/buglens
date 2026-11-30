"""Code review: category scores, line comments, and strengths."""
from __future__ import annotations

from app.analysis.static_analyzer import SEVERITY_WEIGHT, FileReport, grade_for
from app.llm import LLMClient
from app.prompts import REVIEW
from app.schemas import FileRequest, ReviewCategory, ReviewComment, ReviewResponse
from app.services.common import ask_json, fallback_warning, norm_severity, numbered, static_hints, static_report, to_int

CATEGORY_MAP = {
    "Readability": {"style"},
    "Maintainability": {"maintainability"},
    "Reliability": {"bug"},
    "Security": {"security"},
    "Performance": {"performance"},
}
NOTES = {
    "Readability": ("Naming and formatting read cleanly.", "Long lines or inconsistent style slow readers down."),
    "Maintainability": ("Functions are small and focused.", "Long or complex functions will be hard to change safely."),
    "Reliability": ("No defect patterns were detected.", "Error handling and edge cases need attention."),
    "Security": ("No security-sensitive patterns were detected.", "Security findings should be fixed before release."),
    "Performance": ("No obvious performance traps.", "Some hot paths do avoidable work."),
}


def offline_review(report: FileReport) -> ReviewResponse:
    categories = []
    for name, cats in CATEGORY_MAP.items():
        weight = sum(SEVERITY_WEIGHT[i["severity"]] for i in report.issues if i["category"] in cats)
        if name == "Maintainability":
            weight += max(0, report.max_complexity - 8) * 1.5
        if name == "Readability" and report.loc:
            ratio = report.comment_lines / max(1, report.loc + report.comment_lines)
            weight += 4 if ratio < 0.05 else 0
        score = int(max(20, 100 - weight * 4))
        good, bad = NOTES[name]
        categories.append(ReviewCategory(name=name, score=score, note=good if score >= 85 else bad))

    overall = round(sum(c.score for c in categories) / len(categories))
    comments = [
        ReviewComment(line=i["line"], severity=i["severity"], title=i["title"], message=i["message"],
                      suggestion=i["suggestion"]) for i in report.issues[:10]
    ]
    strengths = []
    if report.functions and max(f.length for f in report.functions) <= 40:
        strengths.append("Functions are short enough to read in one screen.")
    if report.functions and report.max_complexity <= 6:
        strengths.append("Control flow is simple; each function has few branches.")
    if report.loc and report.comment_lines / max(1, report.loc) >= 0.12:
        strengths.append("Good comment density explains intent.")
    if not any(i["category"] == "security" for i in report.issues):
        strengths.append("No hardcoded secrets or injection patterns found.")

    worst = min(categories, key=lambda c: c.score)
    summary = (
        f"Overall this file scores {overall}/100. The weakest area is {worst.name.lower()} ({worst.score}/100)"
        + (f", led by “{comments[0].title}” on line {comments[0].line}." if comments else ".")
        + " Address the highest-severity comments first, then re-run the review."
    )
    return ReviewResponse(score=overall, grade=grade_for(overall), summary=summary, categories=categories,
                          comments=comments, strengths=strengths[:4], provider="Offline engine (static analysis)")


async def review_code(req: FileRequest, llm: LLMClient) -> ReviewResponse:
    report = static_report(req.path, req.language, req.content)
    if not llm.enabled:
        return offline_review(report)
    prompt = REVIEW.format(language=report.language, path=req.path, code=numbered(req.content),
                           static_hints=static_hints(report))
    try:
        data = await ask_json(llm, prompt)
        categories = [
            ReviewCategory(name=str(c.get("name", "General")), score=max(0, min(100, to_int(c.get("score"), 70))),
                           note=str(c.get("note", "")))
            for c in data.get("categories", []) if isinstance(c, dict)
        ] or offline_review(report).categories
        comments = [
            ReviewComment(line=to_int(c.get("line")), severity=norm_severity(c.get("severity"), "low"),
                          title=str(c.get("title", "Comment"))[:160], message=str(c.get("message", "")),
                          suggestion=str(c.get("suggestion", "")))
            for c in data.get("comments", [])[:12] if isinstance(c, dict)
        ]
        score = max(0, min(100, to_int(data.get("score"), round(sum(c.score for c in categories) / len(categories)))))
        return ReviewResponse(
            score=score, grade=grade_for(score), summary=str(data.get("summary", "")), categories=categories,
            comments=comments, strengths=[str(s) for s in data.get("strengths", [])][:5], provider=llm.label,
        )
    except Exception as exc:
        result = offline_review(report)
        result.warning = fallback_warning(exc)
        return result
