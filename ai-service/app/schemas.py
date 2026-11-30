"""Request/response models. JSON uses camelCase on the wire to match the Java backend."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Severity = Literal["critical", "high", "medium", "low"]


class Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class SourceFile(Model):
    path: str
    language: Optional[str] = None
    content: str = ""


class Issue(Model):
    path: str
    line: int = 1
    end_line: Optional[int] = None
    severity: Severity = "medium"
    category: str = "bug"
    rule: str = "AI"
    title: str
    message: str = ""
    suggestion: str = ""
    source: Literal["static", "ai"] = "static"


# ------------------------------------------------------------------ analysis
class AnalyzeRequest(Model):
    project_name: str = "project"
    files: list[SourceFile]
    use_llm_summary: bool = True


class Metrics(Model):
    files: int
    code_files: int
    loc: int
    comment_lines: int
    blank_lines: int
    functions: int
    avg_complexity: float
    max_complexity: int
    max_complexity_at: Optional[str] = None
    comment_ratio: float
    large_files: int


class LanguageStat(Model):
    name: str
    key: str
    files: int
    loc: int
    percent: float


class Hotspot(Model):
    path: str
    language: str
    issues: int
    loc: int
    complexity: int
    score: float


class AnalyzeResponse(Model):
    quality_score: float
    grade: str
    score_breakdown: dict[str, float]
    metrics: Metrics
    languages: list[LanguageStat]
    severity_counts: dict[str, int]
    category_counts: dict[str, int]
    hotspots: list[Hotspot]
    issues: list[Issue]
    summary: str
    provider: str


# ------------------------------------------------------------------ file-level AI actions
class FileRequest(Model):
    path: str
    language: Optional[str] = None
    content: str
    project_name: Optional[str] = None
    framework: Optional[str] = None


class BugsResponse(Model):
    summary: str
    issues: list[Issue]
    provider: str
    warning: Optional[str] = None


class ReviewCategory(Model):
    name: str
    score: int
    note: str = ""


class ReviewComment(Model):
    line: int = 1
    severity: Severity = "low"
    title: str
    message: str = ""
    suggestion: str = ""


class ReviewResponse(Model):
    score: int
    grade: str
    summary: str
    categories: list[ReviewCategory]
    comments: list[ReviewComment]
    strengths: list[str] = Field(default_factory=list)
    provider: str
    warning: Optional[str] = None


class TestsResponse(Model):
    framework: str
    language: str
    file_name: str
    code: str
    cases: int
    notes: list[str] = Field(default_factory=list)
    provider: str
    warning: Optional[str] = None


class DocsRequest(Model):
    scope: Literal["file", "project"] = "file"
    project_name: str = "project"
    path: Optional[str] = None
    language: Optional[str] = None
    content: Optional[str] = None
    files: list[SourceFile] = Field(default_factory=list)
    tree: list[str] = Field(default_factory=list)


class DocsResponse(Model):
    title: str
    markdown: str
    provider: str
    warning: Optional[str] = None


# ------------------------------------------------------------------ fix it
class FixRequest(Model):
    path: str
    language: Optional[str] = None
    content: str
    project_name: Optional[str] = None
    issues: list[Issue] = Field(default_factory=list)
    instruction: Optional[str] = None


class FixChange(Model):
    line: int = 1
    title: str
    description: str = ""


class FixResponse(Model):
    path: str
    language: str
    fixed_code: str
    summary: str
    changes: list[FixChange]
    remaining: list[str] = Field(default_factory=list)
    changed: bool
    provider: str
    warning: Optional[str] = None


# ------------------------------------------------------------------ errors
class ExplainErrorRequest(Model):
    error: str
    code: Optional[str] = None
    language: Optional[str] = None


class ErrorLocation(Model):
    file: Optional[str] = None
    line: Optional[int] = None


class ExplainErrorResponse(Model):
    title: str
    summary: str
    error_type: str
    language: str
    location: Optional[ErrorLocation] = None
    root_cause: str
    explanation: str
    fix_steps: list[str]
    fixed_code: Optional[str] = None
    confidence: Literal["high", "medium", "low"] = "medium"
    provider: str
    warning: Optional[str] = None


# ------------------------------------------------------------------ chat
class ChatMessage(Model):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(Model):
    project_name: str = "project"
    messages: list[ChatMessage]
    context_files: list[SourceFile] = Field(default_factory=list)
    tree: list[str] = Field(default_factory=list)
    active_path: Optional[str] = None


class ChatResponse(Model):
    reply: str
    sources: list[str] = Field(default_factory=list)
    provider: str
    warning: Optional[str] = None


class HealthResponse(Model):
    status: str
    provider: str
    model: str
    llm_enabled: bool
    label: str
    version: str
