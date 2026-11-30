"""Runtime configuration for the BugLens AI service.

Everything is driven by environment variables so the same image can run against
OpenAI, Groq, a local Ollama model, Anthropic, Gemini, or fully offline.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

try:  # python-dotenv is optional; load a local .env when it is installed
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover
    pass

# provider -> (default base URL, default model)
PROVIDER_PRESETS: dict[str, tuple[str, str]] = {
    "openai": ("https://api.openai.com/v1", "gpt-4o-mini"),
    "groq": ("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
    "ollama": ("http://localhost:11434/v1", "qwen2.5-coder:7b"),
    "openrouter": ("https://openrouter.ai/api/v1", "meta-llama/llama-3.3-70b-instruct"),
    "lmstudio": ("http://localhost:1234/v1", "local-model"),
    "anthropic": ("https://api.anthropic.com", "claude-haiku-5-5"),
    "gemini": ("https://generativelanguage.googleapis.com/v1beta", "gemini-2.5-flash"),
    "offline": ("", ""),
}

PROVIDER_LABELS = {
    "openai": "OpenAI",
    "groq": "Groq",
    "ollama": "Ollama",
    "openrouter": "OpenRouter",
    "lmstudio": "LM Studio",
    "anthropic": "Anthropic",
    "gemini": "Gemini",
    "offline": "Offline engine",
}


@dataclass(frozen=True)
class Settings:
    provider: str
    api_key: str
    model: str
    base_url: str
    temperature: float
    timeout_seconds: float
    max_context_chars: int
    max_file_chars: int
    cors_origins: list[str]

    @property
    def provider_label(self) -> str:
        label = PROVIDER_LABELS.get(self.provider, self.provider.title())
        return f"{label} ({self.model})" if self.model else label

    @property
    def llm_configured(self) -> bool:
        if self.provider == "offline":
            return False
        # Local runtimes do not need a key.
        if self.provider in {"ollama", "lmstudio"}:
            return True
        return bool(self.api_key)


@lru_cache
def get_settings() -> Settings:
    provider = os.getenv("LLM_PROVIDER", "offline").strip().lower()
    if provider not in PROVIDER_PRESETS:
        provider = "openai"  # any unknown name is treated as an OpenAI-compatible endpoint
    default_url, default_model = PROVIDER_PRESETS[provider]
    origins = os.getenv("CORS_ORIGINS", "http://localhost:8080,http://localhost:5173")
    return Settings(
        provider=provider,
        api_key=os.getenv("LLM_API_KEY", "").strip(),
        model=os.getenv("LLM_MODEL", default_model).strip(),
        base_url=os.getenv("LLM_BASE_URL", default_url).strip().rstrip("/"),
        temperature=float(os.getenv("LLM_TEMPERATURE", "0.2")),
        timeout_seconds=float(os.getenv("LLM_TIMEOUT_SECONDS", "120")),
        max_context_chars=int(os.getenv("MAX_CONTEXT_CHARS", "60000")),
        max_file_chars=int(os.getenv("MAX_FILE_CHARS", "40000")),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
    )
