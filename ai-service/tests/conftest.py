"""Test setup: lets the service tests run even where httpx is not installed."""
import sys
import types

try:  # pragma: no cover
    import httpx  # noqa: F401
except ImportError:  # pragma: no cover
    stub = types.ModuleType("httpx")

    class HTTPError(Exception):
        pass

    class AsyncClient:  # never used by the offline tests
        def __init__(self, *a, **k):
            raise RuntimeError("httpx is not installed")

    stub.HTTPError = HTTPError
    stub.AsyncClient = AsyncClient
    sys.modules["httpx"] = stub
