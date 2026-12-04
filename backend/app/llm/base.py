"""Provider-agnostic LLM interface (Req 8.2).

Adapters receive the API key at construction time and read it only via
``get_secret_value()`` at the call site. Keys are never logged or stored in
``repr`` output.
"""

from __future__ import annotations

import asyncio
import json
import re
from typing import Protocol, runtime_checkable

from pydantic import BaseModel, SecretStr, ValidationError


@runtime_checkable
class LLMClient(Protocol):
    async def complete(
        self, system: str, prompt: str, *, json_schema: dict | None = None
    ) -> str: ...

    async def complete_json(
        self, system: str, prompt: str, model: type[BaseModel]
    ) -> BaseModel: ...


def schema_instruction(json_schema: dict) -> str:
    """Text appended to the system prompt asking for schema-conforming JSON."""
    return (
        "Respond with a single JSON value only, no prose or code fences, "
        "conforming to this JSON Schema:\n" + json.dumps(json_schema)
    )


VALIDATION_RETRIES = 2  # extra attempts after the first invalid output (Req 2.5)
TRANSIENT_RETRIES = 3  # backoff retries for rate-limit/transient errors (Req 8.6)
BACKOFF_BASE_S = 1.0


class LLMOutputError(Exception):
    """Model output failed schema validation after all retries."""

    code = "llm_invalid_output"


class LLMTransientError(Exception):
    """Transient/rate-limit failure persisted after all backoff retries."""

    code = "llm_unavailable"


_TRANSIENT_NAMES = re.compile(
    r"RateLimit|Timeout|Connection|Overloaded|ServiceUnavailable|"
    r"InternalServer|ResourceExhausted|TooManyRequests|Unavailable|DeadlineExceeded",
    re.IGNORECASE,
)


def is_transient_error(exc: BaseException) -> bool:
    """Provider-agnostic check for rate-limit / transient failures."""
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError, ConnectionError)):
        return True
    status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if isinstance(status, int) and (status in (408, 429) or 500 <= status < 600):
        return True
    return any(_TRANSIENT_NAMES.search(c.__name__) for c in type(exc).__mro__)


def _extract_json(text: str) -> str:
    """Strip optional markdown code fences around a JSON payload."""
    s = text.strip()
    m = re.match(r"^```(?:json)?\s*(.*?)\s*```$", s, re.DOTALL | re.IGNORECASE)
    return m.group(1) if m else s


async def complete_json_with_retry(
    client: LLMClient,
    system: str,
    prompt: str,
    model: type[BaseModel],
) -> BaseModel:
    """Call ``client.complete`` and validate into ``model``.

    - Invalid JSON/schema: retry up to 2 more times, feeding the validation
      errors back into the prompt, then raise ``LLMOutputError``.
    - Transient errors: exponential backoff, up to 3 retries, then raise
      ``LLMTransientError``. Non-transient errors propagate unchanged.
    Error messages never include credentials or raw model output.
    """
    schema = model.model_json_schema()
    current_prompt = prompt
    validation_failures = 0
    transient_failures = 0
    while True:
        try:
            raw = await client.complete(system, current_prompt, json_schema=schema)
        except Exception as exc:  # noqa: BLE001
            if not is_transient_error(exc):
                raise
            if transient_failures >= TRANSIENT_RETRIES:
                raise LLMTransientError(
                    f"LLM call failed after {TRANSIENT_RETRIES} retries "
                    f"({type(exc).__name__})"
                ) from None
            await asyncio.sleep(BACKOFF_BASE_S * (2**transient_failures))
            transient_failures += 1
            continue
        try:
            return model.model_validate_json(_extract_json(raw))
        except ValidationError as exc:
            if validation_failures >= VALIDATION_RETRIES:
                raise LLMOutputError(
                    f"LLM output failed validation after {VALIDATION_RETRIES} retries"
                ) from None
            validation_failures += 1
            errors = json.dumps(
                [
                    {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]}
                    for e in exc.errors()
                ]
            )
            current_prompt = (
                f"{prompt}\n\nYour previous response failed validation with these "
                f"errors:\n{errors}\nReturn corrected JSON only."
            )


class BaseAdapter:
    """Shared plumbing for provider adapters."""

    def __init__(self, model: str, api_key: SecretStr) -> None:
        self._model = model
        self._api_key = api_key

    def __repr__(self) -> str:  # never expose the key
        return f"{type(self).__name__}(model={self._model!r})"

    async def complete(
        self, system: str, prompt: str, *, json_schema: dict | None = None
    ) -> str:
        raise NotImplementedError

    async def complete_json(
        self, system: str, prompt: str, model: type[BaseModel]
    ) -> BaseModel:
        return await complete_json_with_retry(self, system, prompt, model)
