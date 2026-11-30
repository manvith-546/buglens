"""Project-wide analysis: static engine + optional model-written summary."""
from __future__ import annotations

import json

from app.analysis.static_analyzer import analyze_project, template_summary
from app.llm import LLMClient
from app.prompts import PROJECT_SUMMARY, SYSTEM
from app.schemas import AnalyzeRequest, AnalyzeResponse
from app.services.common import log


async def run_analysis(req: AnalyzeRequest, llm: LLMClient) -> AnalyzeResponse:
    result = analyze_project([(f.path, f.language, f.content) for f in req.files])
    result.pop("reports", None)
    summary = template_summary(result)
    provider = "Offline engine (static analysis)"

    if llm.enabled and req.use_llm_summary and result["issues"]:
        findings = "\n".join(
            f"- [{i['severity']}] {i['title']} in {i['path']}:{i['line']}" for i in result["issues"][:15]
        )
        prompt = PROJECT_SUMMARY.format(
            project_name=req.project_name,
            metrics=json.dumps({"score": result["quality_score"], "grade": result["grade"], **result["metrics"],
                                "severity": result["severity_counts"]}),
            findings=findings,
        )
        try:
            text = (await llm.complete(SYSTEM, prompt, max_tokens=500)).strip()
            if text:
                summary, provider = text, llm.label
        except Exception as exc:  # summary is a nice-to-have; never fail the analysis for it
            log.warning("Summary generation failed: %s", exc)

    return AnalyzeResponse(summary=summary, provider=provider, **result)
