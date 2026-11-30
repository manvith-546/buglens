"""Service tests: offline fallbacks, model-output parsing, and wire format."""
import asyncio
import json

from app.config import get_settings
from app.llm import LLMClient, LLMError
from app.schemas import AnalyzeRequest, ChatMessage, ChatRequest, DocsRequest, ExplainErrorRequest, FileRequest, SourceFile
from app.services.analysis import run_analysis
from app.services.bugs import find_bugs
from app.services.chat import chat
from app.services.docs import generate_docs
from app.services.errors import explain_error
from app.services.review import review_code
from app.services.tests_gen import generate_tests
from tests.test_static_analyzer import JAVA, JS, PY

OFFLINE = LLMClient(get_settings())


class FakeLLM(LLMClient):
    """Returns canned text so the model code paths can be tested without a network."""
    enabled = True

    def __init__(self, reply: str | Exception):
        super().__init__(get_settings())
        self.reply = reply
        self.calls = 0

    @property
    def label(self):
        return "Fake (unit-test)"

    async def complete(self, system, messages, *, json_mode=False, max_tokens=4096):
        self.calls += 1
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


def run(coro):
    return asyncio.run(coro)


# ------------------------------------------------------------------ offline behaviour
def test_offline_bugs_only_returns_defects():
    res = run(find_bugs(FileRequest(path="Invoice.java", content=JAVA), OFFLINE))
    assert res.issues and all(i.category in {"bug", "security", "performance"} for i in res.issues)
    assert res.issues[0].severity == "critical"
    assert "Offline" in res.provider


def test_offline_review_has_five_categories():
    res = run(review_code(FileRequest(path="loader.py", content=PY), OFFLINE))
    assert [c.name for c in res.categories] == ["Readability", "Maintainability", "Reliability", "Security", "Performance"]
    assert 0 <= res.score <= 100 and res.grade in "ABCDF"
    assert res.comments


def test_offline_python_tests_are_valid_python():
    src = "def add(a: int, b: int) -> int:\n    if a < 0:\n        raise ValueError('neg')\n    return a + b\n\n" \
          "class Cart:\n    def __init__(self, owner: str):\n        self.owner = owner\n    def total(self, items):\n        return sum(items)\n"
    res = run(generate_tests(FileRequest(path="src/shop/cart.py", content=src), OFFLINE))
    compile(res.code, "test_cart.py", "exec")
    assert "from shop.cart import add, Cart" in res.code
    assert "pytest.raises(ValueError)" in res.code
    assert res.file_name == "test_cart.py" and res.cases >= 4


def test_offline_java_tests_use_mockito_for_injected_services():
    src = """package com.acme;
public class OrderService {
    private final OrderRepository repo;
    public OrderService(OrderRepository repo) { this.repo = repo; }
    public Order place(String customer, int qty) { return repo.save(new Order(customer, qty)); }
    public void cancel(Long id) { repo.deleteById(id); }
}"""
    res = run(generate_tests(FileRequest(path="OrderService.java", content=src), OFFLINE))
    assert res.file_name == "OrderServiceTest.java"
    assert "@Mock" in res.code and "private OrderRepository repo;" in res.code and "@InjectMocks" in res.code
    assert "place_withValidInput_returnsExpectedResult" in res.code
    assert "assertDoesNotThrow(() -> orderService.cancel(id));" in res.code
    assert res.code.count("{") == res.code.count("}")


def test_offline_js_tests():
    res = run(generate_tests(FileRequest(path="web/src/sync.js", content=JS), OFFLINE))
    assert "import { syncUsers } from './sync';" in res.code
    assert "await syncUsers(" in res.code
    assert res.file_name == "sync.test.js"


def test_offline_file_docs_and_readme():
    doc = run(generate_docs(DocsRequest(scope="file", path="app/loader.py", content=PY), OFFLINE))
    assert "## Public API" in doc.markdown and "`load`" in doc.markdown
    readme = run(generate_docs(DocsRequest(
        scope="project", project_name="shop",
        tree=["backend/pom.xml", "backend/src/main/java/App.java", "frontend/package.json", "docker-compose.yml"],
        files=[SourceFile(path="backend/pom.xml", content="<artifactId>spring-boot-starter-web</artifactId>"),
               SourceFile(path="frontend/package.json", content=json.dumps({"dependencies": {"react": "19"}}))],
    ), OFFLINE))
    assert "# shop" in readme.markdown and "Spring Boot" in readme.markdown and "React" in readme.markdown
    assert "docker compose up" in readme.markdown


def test_offline_error_explainer_java_trace():
    trace = """Exception in thread "main" java.lang.NullPointerException: Cannot invoke "String.length()" because "name" is null
    at com.acme.UserService.greet(UserService.java:42)
    at com.acme.App.main(App.java:10)"""
    res = run(explain_error(ExplainErrorRequest(error=trace), OFFLINE))
    assert res.error_type == "NullPointerException" and res.language == "java"
    assert res.location.file == "UserService.java" and res.location.line == 42
    assert len(res.fix_steps) >= 3


def test_offline_error_explainer_python_and_js():
    py = 'Traceback (most recent call last):\n  File "/app/main.py", line 8, in <module>\n    print(cfg["port"])\nKeyError: \'port\''
    res = run(explain_error(ExplainErrorRequest(error=py), OFFLINE))
    assert res.error_type == "KeyError" and res.location.line == 8
    js = "TypeError: Cannot read properties of undefined (reading 'map')\n    at UserList (src/UserList.jsx:14:22)"
    res = run(explain_error(ExplainErrorRequest(error=js), OFFLINE))
    assert res.title == "Property read on undefined" and res.location.file == "src/UserList.jsx"


def test_offline_chat_searches_code():
    req = ChatRequest(messages=[ChatMessage(role="user", content="Where is syncUsers defined?")],
                      context_files=[SourceFile(path="web/src/sync.js", content=JS)], tree=["web/src/sync.js"])
    res = run(chat(req, OFFLINE))
    assert "web/src/sync.js:1" in res.reply and res.sources == ["web/src/sync.js"]


def test_analysis_wire_format_is_camel_case():
    res = run(run_analysis(AnalyzeRequest(project_name="demo", files=[SourceFile(path="a.py", content=PY)]), OFFLINE))
    wire = res.model_dump(by_alias=True)
    assert {"qualityScore", "severityCounts", "scoreBreakdown"} <= set(wire)
    assert "commentLines" in wire["metrics"]
    assert "endLine" in wire["issues"][0]
    # Requests accept camelCase from the Java backend.
    assert AnalyzeRequest.model_validate({"projectName": "x", "files": []}).project_name == "x"


# ------------------------------------------------------------------ model-backed paths
def test_bugs_parses_fenced_model_json_and_normalises():
    reply = """Here you go:
```json
{"summary": "Risky.", "issues": [{"line": "9", "severity": "Major", "category": "Security",
  "title": "SQL injection", "message": "m", "suggestion": "s"},]}
```"""
    res = run(find_bugs(FileRequest(path="Invoice.java", content=JAVA), FakeLLM(reply)))
    assert res.summary == "Risky."
    first = res.issues[0]
    assert (first.line, first.severity, first.category, first.source) == (9, "high", "security", "ai")


def test_model_failure_falls_back_with_warning():
    res = run(review_code(FileRequest(path="loader.py", content=PY), FakeLLM(LLMError("timeout"))))
    assert res.warning and "timeout" in res.warning and res.categories


def test_tests_from_model():
    reply = json.dumps({"framework": "pytest", "fileName": "test_x.py", "code": "```python\ndef test_a():\n    assert 1\n```",
                        "cases": 1, "notes": ["ok"]})
    res = run(generate_tests(FileRequest(path="x.py", content="def a():\n    return 1\n"), FakeLLM(reply)))
    assert res.code.startswith("def test_a") and res.file_name == "test_x.py"


def test_explain_error_from_model():
    reply = json.dumps({"title": "NPE", "summary": "s", "errorType": "NullPointerException", "language": "java",
                        "location": {"file": "A.java", "line": 3}, "rootCause": "r", "explanation": "e",
                        "fixSteps": ["a", "b"], "fixedCode": "null", "confidence": "HIGH"})
    res = run(explain_error(ExplainErrorRequest(error="java.lang.NullPointerException"), FakeLLM(reply)))
    assert res.location.line == 3 and res.fixed_code is None and res.confidence == "high"
