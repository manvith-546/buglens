"""BugLens AI service — FastAPI entry point.

Run locally:  uvicorn app.main:app --reload --port 8000
Docs:         http://localhost:8000/docs
"""
from __future__ import annotations

import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.llm import LLMClient, get_llm
from app.schemas import (
    AnalyzeRequest, AnalyzeResponse, BugsResponse, ChatRequest, ChatResponse, DocsRequest, DocsResponse,
    ExplainErrorRequest, ExplainErrorResponse, FileRequest, FixRequest, FixResponse, HealthResponse, ReviewResponse,
    TestsResponse,
)
from app.services.analysis import run_analysis
from app.services.bugs import find_bugs
from app.services.chat import chat
from app.services.docs import generate_docs
from app.services.errors import explain_error
from app.services.fixer import fix_code
from app.services.review import review_code
from app.services.tests_gen import generate_tests

VERSION = "1.1.0"
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

app = FastAPI(
    title="BugLens AI Service",
    version=VERSION,
    description="Static analysis and LLM-powered code intelligence for BugLens.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
async def health(llm: LLMClient = Depends(get_llm)) -> HealthResponse:
    s = get_settings()
    return HealthResponse(status="ok", provider=s.provider if llm.enabled else "offline", model=s.model if llm.enabled else "",
                          llm_enabled=llm.enabled, label=llm.label, version=VERSION)


@app.post("/analyze", response_model=AnalyzeResponse)
async def analyze(req: AnalyzeRequest, llm: LLMClient = Depends(get_llm)) -> AnalyzeResponse:
    return await run_analysis(req, llm)


@app.post("/bugs", response_model=BugsResponse)
async def bugs(req: FileRequest, llm: LLMClient = Depends(get_llm)) -> BugsResponse:
    return await find_bugs(req, llm)


@app.post("/review", response_model=ReviewResponse)
async def review(req: FileRequest, llm: LLMClient = Depends(get_llm)) -> ReviewResponse:
    return await review_code(req, llm)


@app.post("/tests", response_model=TestsResponse)
async def tests(req: FileRequest, llm: LLMClient = Depends(get_llm)) -> TestsResponse:
    return await generate_tests(req, llm)


@app.post("/fix", response_model=FixResponse)
async def fix(req: FixRequest, llm: LLMClient = Depends(get_llm)) -> FixResponse:
    return await fix_code(req, llm)


@app.post("/generate-docs", response_model=DocsResponse)
async def docs(req: DocsRequest, llm: LLMClient = Depends(get_llm)) -> DocsResponse:
    return await generate_docs(req, llm)


@app.post("/explain-error", response_model=ExplainErrorResponse)
async def explain(req: ExplainErrorRequest, llm: LLMClient = Depends(get_llm)) -> ExplainErrorResponse:
    return await explain_error(req, llm)


@app.post("/chat", response_model=ChatResponse)
async def chat_endpoint(req: ChatRequest, llm: LLMClient = Depends(get_llm)) -> ChatResponse:
    return await chat(req, llm)
