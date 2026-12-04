"""Anthropic adapter."""

from __future__ import annotations

from .base import BaseAdapter, schema_instruction


class AnthropicClient(BaseAdapter):
    async def complete(
        self, system: str, prompt: str, *, json_schema: dict | None = None
    ) -> str:
        from anthropic import AsyncAnthropic  # lazy: SDK imported only when used

        if json_schema is not None:
            system = f"{system}\n\n{schema_instruction(json_schema)}"
        client = AsyncAnthropic(api_key=self._api_key.get_secret_value())
        resp = await client.messages.create(
            model=self._model,
            max_tokens=8192,
            system=system,
            messages=[{"role": "user", "content": prompt}],
        )
        return "".join(
            b.text for b in resp.content if getattr(b, "type", None) == "text"
        )
