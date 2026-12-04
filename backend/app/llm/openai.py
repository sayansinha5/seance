"""OpenAI adapter."""

from __future__ import annotations

from .base import BaseAdapter, schema_instruction


class OpenAIClient(BaseAdapter):
    async def complete(
        self, system: str, prompt: str, *, json_schema: dict | None = None
    ) -> str:
        from openai import AsyncOpenAI  # lazy: SDK imported only when used

        kwargs: dict = {}
        if json_schema is not None:
            system = f"{system}\n\n{schema_instruction(json_schema)}"
            kwargs["response_format"] = {"type": "json_object"}
        client = AsyncOpenAI(api_key=self._api_key.get_secret_value())
        resp = await client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            **kwargs,
        )
        return resp.choices[0].message.content or ""
