"""Groq settings: placeholder keys are ignored and model ids are complete."""
import pytest

from app.config import Settings

BASE = {
    "app_secret_key": "x" * 32,
    "jwt_secret_key": "y" * 32,
    "database_url": "postgresql://unused",
}


def make_settings(**values) -> Settings:
    return Settings(_env_file=None, **BASE, **values)


@pytest.mark.parametrize("value", ["", "  ", "your_groq_api_key_here"])
def test_placeholder_key_counts_as_no_key(value):
    assert make_settings(groq_api_key=value).groq_api_key is None


def test_real_key_is_kept_without_spaces():
    assert make_settings(groq_api_key=" gsk_dummy ").groq_api_key == "gsk_dummy"


def test_short_model_names_get_the_full_id():
    s = make_settings(groq_model_primary="gpt-oss-120b", groq_model_fallback="openai/gpt-oss-20b")
    assert s.groq_model_primary == "openai/gpt-oss-120b"
    assert s.groq_model_fallback == "openai/gpt-oss-20b"
