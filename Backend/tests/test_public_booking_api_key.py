"""
Unit tests for public booking X-API-Key validation in app.public_booking.verify_api_key.

Run from Backend/:
    pytest tests/test_public_booking_api_key.py -v
"""

import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

# Allow standalone discovery from either repo root or Backend/
sys.path.insert(0, str(Path(__file__).parent.parent))

from app import public_booking
from app.core.config import Settings, get_settings
from app.public_booking import verify_api_key

TEST_DUMMY_KEY = "test-only-dummy-booking-key"


@pytest.fixture(autouse=True)
def reset_settings_cache(monkeypatch):
    """Ensure each test runs with an isolated environment and clean get_settings cache."""
    monkeypatch.delenv("PUBLIC_BOOKING_API_KEY", raising=False)
    get_settings.cache_clear()
    try:
        yield
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
@pytest.mark.parametrize("omitted_or_blank", [None, "", "   ", "\t\n"])
async def test_verify_api_key_rejects_omitted_or_blank_header(monkeypatch, omitted_or_blank):
    """Omitting or sending a blank X-API-Key header must fail closed with HTTP 401."""
    monkeypatch.setenv("PUBLIC_BOOKING_API_KEY", TEST_DUMMY_KEY)
    get_settings.cache_clear()

    with pytest.raises(HTTPException) as exc_info:
        await verify_api_key(omitted_or_blank)

    assert exc_info.value.status_code == 401
    assert exc_info.value.detail == "Missing API key"


@pytest.mark.asyncio
async def test_verify_api_key_rejects_omitted_header_even_when_server_key_unset(monkeypatch):
    """Omitting X-API-Key still raises HTTP 401 even when PUBLIC_BOOKING_API_KEY is unset."""
    monkeypatch.setattr(public_booking, "get_settings", lambda: Settings(_env_file=None))

    with pytest.raises(HTTPException) as exc_info:
        await verify_api_key(None)

    assert exc_info.value.status_code == 401
    assert exc_info.value.detail == "Missing API key"


@pytest.mark.asyncio
async def test_verify_api_key_raises_503_when_unset(monkeypatch):
    """Providing X-API-Key when PUBLIC_BOOKING_API_KEY is unset raises HTTP 503."""
    settings = Settings(_env_file=None)
    assert settings.public_booking_api_key is None
    monkeypatch.setattr(public_booking, "get_settings", lambda: settings)

    with pytest.raises(HTTPException) as exc_info:
        await verify_api_key(TEST_DUMMY_KEY)

    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "Public booking API key is not configured"


@pytest.mark.asyncio
@pytest.mark.parametrize("configured_value", ["", "   ", "\t\n"])
async def test_verify_api_key_raises_503_when_empty_or_whitespace(monkeypatch, configured_value):
    """Providing X-API-Key when PUBLIC_BOOKING_API_KEY is empty/whitespace raises HTTP 503."""
    monkeypatch.setenv("PUBLIC_BOOKING_API_KEY", configured_value)
    get_settings.cache_clear()

    with pytest.raises(HTTPException) as exc_info:
        await verify_api_key(TEST_DUMMY_KEY)

    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "Public booking API key is not configured"


@pytest.mark.asyncio
@pytest.mark.parametrize("candidate_key", ["wrong-dummy-key", f"{TEST_DUMMY_KEY}-extra", "non-ascii-\u00e9"])
async def test_verify_api_key_raises_401_on_mismatch(monkeypatch, candidate_key):
    """Providing a mismatched X-API-Key raises HTTP 401."""
    monkeypatch.setenv("PUBLIC_BOOKING_API_KEY", TEST_DUMMY_KEY)
    get_settings.cache_clear()

    with pytest.raises(HTTPException) as exc_info:
        await verify_api_key(candidate_key)

    assert exc_info.value.status_code == 401
    assert exc_info.value.detail == "Invalid API key"


@pytest.mark.asyncio
@pytest.mark.parametrize("configured_value", [TEST_DUMMY_KEY, f"  {TEST_DUMMY_KEY}\n"])
async def test_verify_api_key_passes_when_matching(monkeypatch, configured_value):
    """Providing a matching X-API-Key passes validation (after trimming configured key whitespace)."""
    monkeypatch.setenv("PUBLIC_BOOKING_API_KEY", configured_value)
    get_settings.cache_clear()

    assert await verify_api_key(TEST_DUMMY_KEY) is True
