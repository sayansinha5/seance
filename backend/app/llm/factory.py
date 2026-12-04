"""Select the LLM adapter from settings (Req 8.2)."""

from __future__ import annotations

from ..config import get_settings
from .anthropic import AnthropicClient
from .base import LLMClient
from .gemini import GeminiClient
from .openai import OpenAIClient

_ADAPTERS = {
    "anthropic": AnthropicClient,
    "openai": OpenAIClient,
    "gemini": GeminiClient,
}


def get_client() -> LLMClient:
    """Return the adapter matching ``LLM_PROVIDER``."""
    s = get_settings()
    return _ADAPTERS[s.LLM_PROVIDER](s.LLM_MODEL, s.LLM_API_KEY)
