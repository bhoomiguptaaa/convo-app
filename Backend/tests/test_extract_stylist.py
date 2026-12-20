"""Unit tests for dynamic stylist extraction in app.chat."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.chat import extract_stylist_from_text


def test_extract_stylist_returns_none_without_stylists():
    assert extract_stylist_from_text("Book with Alex", None) == (None, None)
    assert extract_stylist_from_text("Book with Alex", []) == (None, None)


def test_extract_stylist_matches_dynamic_tenant_stylist():
    stylists = [
        {"id": 11, "name": "Priya Patel"},
        {"id": 22, "name": "Marcus Vance"},
    ]
    assert extract_stylist_from_text("Haircut with marcus tomorrow at 2pm", stylists) == (
        22,
        "Marcus Vance",
    )


def test_extract_stylist_prefers_full_name_over_shared_first_name():
    stylists = [
        {"id": 1, "name": "Alex Smith"},
        {"id": 2, "name": "Alex Jones"},
    ]
    assert extract_stylist_from_text("Can I book Alex Jones?", stylists) == (
        2,
        "Alex Jones",
    )
    assert extract_stylist_from_text("Can I book Alex?", stylists) == (
        1,
        "Alex Smith",
    )


def test_extract_stylist_respects_word_boundaries():
    stylists = [{"id": 7, "name": "Al"}]
    assert extract_stylist_from_text("Book with Alex tomorrow", stylists) == (None, None)
    assert extract_stylist_from_text("Book with Al tomorrow", stylists) == (7, "Al")
