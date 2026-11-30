"""Helpers for pulling structured JSON out of free-form model output."""
from __future__ import annotations

import json
import re
from typing import Any

_FENCE_RE = re.compile(r"```(?:json|JSON)?\s*(.*?)```", re.DOTALL)
_TRAILING_COMMA_RE = re.compile(r",\s*([}\]])")


def extract_json(text: str) -> Any:
    """Return the first JSON object/array found in `text`.

    Handles ```json fences, leading prose, and trailing commas — the three most
    common ways models break otherwise-valid JSON.
    """
    if not text or not text.strip():
        raise ValueError("Empty model response")

    candidates: list[str] = [m.group(1) for m in _FENCE_RE.finditer(text)]
    candidates.append(text)

    for candidate in candidates:
        candidate = candidate.strip()
        for opener, closer in (("{", "}"), ("[", "]")):
            start = candidate.find(opener)
            end = candidate.rfind(closer)
            if start == -1 or end <= start:
                continue
            chunk = candidate[start : end + 1]
            for attempt in (chunk, _TRAILING_COMMA_RE.sub(r"\1", chunk)):
                try:
                    return json.loads(attempt)
                except json.JSONDecodeError:
                    continue
    raise ValueError("No valid JSON found in model response")


def strip_fences(text: str) -> str:
    """Remove a single wrapping ```lang fence (used for code-only answers)."""
    match = re.match(r"^\s*```[\w+-]*\s*\n(.*?)\n?```\s*$", text, re.DOTALL)
    return match.group(1) if match else text


def number_lines(content: str, max_chars: int) -> str:
    """Prefix each line with its number so models can reference exact lines."""
    out, size = [], 0
    for i, line in enumerate(content.splitlines(), start=1):
        row = f"{i:>4} | {line}"
        size += len(row) + 1
        if size > max_chars:
            out.append(f"     | ... (truncated after line {i - 1})")
            break
        out.append(row)
    return "\n".join(out)
