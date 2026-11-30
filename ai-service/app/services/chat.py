"""Project-aware chat ("Ask BugLens")."""
from __future__ import annotations

import re

from app.config import get_settings
from app.llm import LLMClient, LLMError
from app.prompts import CHAT_SYSTEM
from app.schemas import ChatRequest, ChatResponse
from app.services.common import format_files

STOPWORDS = {
    "the", "and", "for", "with", "this", "that", "what", "how", "does", "where", "which", "why", "are", "is", "can",
    "you", "explain", "show", "code", "file", "files", "function", "class", "method", "about", "from", "into", "there",
    "work", "works", "used", "use", "when", "should", "would", "could", "please", "tell", "me", "our", "my", "a", "an",
}


def _keywords(text: str) -> list[str]:
    words = re.findall(r"[A-Za-z_][\w.]{2,}", text)
    return [w for w in dict.fromkeys(w.lower() for w in words) if w not in STOPWORDS][:8]


def offline_answer(req: ChatRequest) -> ChatResponse:
    question = req.messages[-1].content if req.messages else ""
    keys = _keywords(question)
    hits: list[tuple[str, int, str]] = []
    for f in req.context_files:
        for i, line in enumerate(f.content.splitlines(), start=1):
            low = line.lower()
            if keys and any(k in low for k in keys):
                hits.append((f.path, i, line.strip()))
            if len(hits) >= 12:
                break
    path_hits = [p for p in req.tree if any(k in p.lower() for k in keys)][:8]
    parts = ["I'm running without a language model, so this answer comes from searching the code.\n"]
    if path_hits:
        parts.append("**Files whose names match your question:**\n" + "\n".join(f"- `{p}`" for p in path_hits))
    if hits:
        parts.append("**Matching lines:**\n" + "\n".join(f"- `{p}:{n}` — `{t[:140]}`" for p, n, t in hits))
    if not path_hits and not hits:
        parts.append(f"Nothing in the open files matched {', '.join(f'`{k}`' for k in keys) or 'your question'}. "
                     "Try naming a class, function, or file.")
    parts.append("\nSet `LLM_PROVIDER` (for example `groq` or `ollama`) to get full conversational answers.")
    sources = list(dict.fromkeys([h[0] for h in hits] + path_hits))[:8]
    return ChatResponse(reply="\n\n".join(parts), sources=sources, provider="Offline engine (code search)")


async def chat(req: ChatRequest, llm: LLMClient) -> ChatResponse:
    if not llm.enabled:
        return offline_answer(req)
    settings = get_settings()
    system = CHAT_SYSTEM.format(
        project_name=req.project_name,
        tree="\n".join(req.tree[:300]) or "(not provided)",
        files=format_files(req.context_files, settings.max_context_chars - 6000),
    )
    if req.active_path:
        system += f"\n\nThe developer currently has `{req.active_path}` open."
    history = [{"role": m.role, "content": m.content} for m in req.messages[-12:]]
    try:
        reply = await llm.complete(system, history, max_tokens=3000)
        return ChatResponse(reply=reply.strip(), sources=[f.path for f in req.context_files][:8], provider=llm.label)
    except LLMError as exc:
        result = offline_answer(req)
        result.warning = f"The language model was unavailable ({exc})."
        return result
