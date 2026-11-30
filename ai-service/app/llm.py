"""Provider-agnostic LLM client.

Supported back-ends:
  * Any OpenAI-compatible Chat Completions API (OpenAI, Groq, Ollama, OpenRouter, LM Studio)
  * Anthropic Messages API
  * Google Gemini generateContent API
  * "offline" — no model; services fall back to the static analysis engine
"""
from __future__ import annotations

import logging
from functools import lru_cache
from typing import Iterable

import httpx

from app.config import Settings, get_settings

log = logging.getLogger("buglens.llm")

Message = dict[str, str]  # {"role": "user" | "assistant", "content": "..."}


class LLMError(RuntimeError):
    """Raised when the model is not configured or the provider call fails."""


class LLMClient:
    name = "offline"
    enabled = False

    def __init__(self, settings: Settings):
        self.settings = settings
        self.model = settings.model

    @property
    def label(self) -> str:
        return self.settings.provider_label if self.enabled else "Offline engine (static analysis)"

    async def complete(
        self,
        system: str,
        messages: Iterable[Message] | str,
        *,
        json_mode: bool = False,
        max_tokens: int = 4096,
    ) -> str:
        raise LLMError("No language model is configured. Set LLM_PROVIDER and LLM_API_KEY.")

    @staticmethod
    def _normalize(messages: Iterable[Message] | str) -> list[Message]:
        if isinstance(messages, str):
            return [{"role": "user", "content": messages}]
        cleaned = []
        for m in messages:
            role = "assistant" if m.get("role") == "assistant" else "user"
            content = (m.get("content") or "").strip()
            if content:
                cleaned.append({"role": role, "content": content})
        return cleaned or [{"role": "user", "content": "Hello"}]

    async def _post(self, url: str, payload: dict, headers: dict) -> dict:
        try:
            async with httpx.AsyncClient(timeout=self.settings.timeout_seconds) as client:
                resp = await client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            raise LLMError(f"Could not reach {self.settings.provider} at {url}: {exc}") from exc
        if resp.status_code >= 400:
            raise LLMError(f"{self.settings.provider} returned {resp.status_code}: {resp.text[:400]}")
        return resp.json()


class OpenAICompatibleClient(LLMClient):
    name = "openai-compatible"
    enabled = True
    JSON_MODE_PROVIDERS = {"openai", "groq"}

    async def complete(self, system, messages, *, json_mode=False, max_tokens=4096):
        msgs = [{"role": "system", "content": system}, *self._normalize(messages)]
        payload = {
            "model": self.model,
            "messages": msgs,
            "temperature": self.settings.temperature,
            "max_tokens": max_tokens,
        }
        headers = {"Content-Type": "application/json"}
        if self.settings.api_key:
            headers["Authorization"] = f"Bearer {self.settings.api_key}"
        url = f"{self.settings.base_url}/chat/completions"
        if json_mode and self.settings.provider in self.JSON_MODE_PROVIDERS:
            try:
                data = await self._post(url, {**payload, "response_format": {"type": "json_object"}}, headers)
                return data["choices"][0]["message"]["content"] or ""
            except LLMError as exc:  # some models reject response_format — retry without it
                log.warning("JSON mode rejected, retrying without it: %s", exc)
        data = await self._post(url, payload, headers)
        try:
            return data["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError) as exc:
            raise LLMError(f"Unexpected response shape: {str(data)[:300]}") from exc


class AnthropicClient(LLMClient):
    name = "anthropic"
    enabled = True

    async def complete(self, system, messages, *, json_mode=False, max_tokens=4096):
        payload = {
            "model": self.model,
            "max_tokens": max_tokens,
            "system": system,
            "messages": self._normalize(messages),
            "temperature": self.settings.temperature,
        }
        headers = {
            "x-api-key": self.settings.api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        data = await self._post(f"{self.settings.base_url}/v1/messages", payload, headers)
        parts = [b.get("text", "") for b in data.get("content", []) if b.get("type") == "text"]
        if not parts:
            raise LLMError(f"Unexpected response shape: {str(data)[:300]}")
        return "".join(parts)


class GeminiClient(LLMClient):
    name = "gemini"
    enabled = True

    async def complete(self, system, messages, *, json_mode=False, max_tokens=4096):
        contents = [
            {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
            for m in self._normalize(messages)
        ]
        generation = {"temperature": self.settings.temperature, "maxOutputTokens": max_tokens}
        if json_mode:
            generation["responseMimeType"] = "application/json"
        payload = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": contents,
            "generationConfig": generation,
        }
        headers = {"Content-Type": "application/json", "x-goog-api-key": self.settings.api_key}
        url = f"{self.settings.base_url}/models/{self.model}:generateContent"
        data = await self._post(url, payload, headers)
        try:
            parts = data["candidates"][0]["content"]["parts"]
            return "".join(p.get("text", "") for p in parts)
        except (KeyError, IndexError) as exc:
            raise LLMError(f"Unexpected response shape: {str(data)[:300]}") from exc


@lru_cache
def get_llm() -> LLMClient:
    settings = get_settings()
    if not settings.llm_configured:
        return LLMClient(settings)
    if settings.provider == "anthropic":
        return AnthropicClient(settings)
    if settings.provider == "gemini":
        return GeminiClient(settings)
    return OpenAICompatibleClient(settings)
