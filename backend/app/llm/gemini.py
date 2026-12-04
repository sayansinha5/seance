"""Gemini adapter (google-genai SDK)."""

from __future__ import annotations

from .base import BaseAdapter, schema_instruction


class GeminiClient(BaseAdapter):
    async def complete(
        self, system: str, prompt: str, *, json_schema: dict | None = None
    ) -> str:
        from google import genai  # lazy: SDK imported only when used
        from google.genai import types

        config_kwargs: dict = {}
        if json_schema is not None:
            system = f"{system}\n\n{schema_instruction(json_schema)}"
            config_kwargs["response_mime_type"] = "application/json"
        client = genai.Client(api_key=self._api_key.get_secret_value())
        resp = await client.aio.models.generate_content(
            model=self._model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system, **config_kwargs
            ),
        )
        return resp.text or ""
