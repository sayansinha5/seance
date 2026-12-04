"""Behavior Spec models produced by the Coroner (Autopsy stage)."""

from __future__ import annotations

import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, model_validator

# LLM-style type names mapped to the six supported types.
TYPE_ALIASES: dict[str, str] = {
    "int": "int", "integer": "int", "long": "int", "bigint": "int",
    "float": "float", "double": "float", "number": "float", "decimal": "float",
    "real": "float",
    "str": "str", "string": "str", "text": "str", "unicode": "str", "char": "str",
    "any": "str",
    "bool": "bool", "boolean": "bool",
    "list": "list", "array": "list", "tuple": "list", "set": "list",
    "dict": "dict", "object": "dict", "map": "dict", "dictionary": "dict",
}


def normalize_type_name(name: Any) -> Any:
    """Map an alias (``integer``, ``Array``, ``list[int]``) to a supported type.

    Unknown names are returned unchanged so validation still rejects them.
    """
    if not isinstance(name, str):
        return name
    base = name.strip().lower()
    for sep in ("[", "<", "("):
        base = base.split(sep, 1)[0].strip()
    return TYPE_ALIASES.get(base, name)


class ParamDomain(BaseModel):
    name: str
    type: Literal["int", "float", "str", "bool", "list", "dict"]
    constraints: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="before")
    @classmethod
    def _alias_type(cls, data: Any) -> Any:
        """Accept type aliases; ``list[int]`` becomes list with items {type: int}."""
        if not isinstance(data, dict) or not isinstance(data.get("type"), str):
            return data
        raw = data["type"]
        out = {**data, "type": normalize_type_name(raw)}
        cons = out.get("constraints")
        if out["type"] == "list" and (cons is None or isinstance(cons, dict)) and "items" not in (cons or {}):
            for op, cl in (("[", "]"), ("<", ">")):
                s = raw.strip()
                if op in s and s.endswith(cl):
                    inner = s[s.index(op) + 1 : -1].strip()
                    if inner:
                        out["constraints"] = {**(cons or {}), "items": {"type": inner}}
                    break
        return out


class DeprecatedHit(BaseModel):
    file: str
    line: int
    api: str
    note: str


# ------------------------------------------------------------ DOM scenarios
# A ``dom`` unit has no callable legacy function (inline jQuery handlers). It is
# verified by replaying scenarios (steps on a fixture page) on both versions
# inside jsdom and comparing what the observers read. Everything below is data
# for the sandbox; bounds keep a hostile or sloppy spec from becoming a payload.
MAX_SCENARIOS = 8
MAX_STEPS = 20
MAX_OBSERVE = 20
MAX_SELECTOR_LEN = 200
MAX_VALUE_LEN = 500
MAX_FIXTURE_CHARS = 20_000
FROM_PROJECT = "from_project"

STEP_ACTIONS = (
    "click", "dblclick", "input", "change", "keydown", "keyup", "focus", "blur",
    "submit", "mouseover", "mouseout", "wait",
)
_ACTION_ALIASES = {
    "press": "keydown", "keypress": "keydown", "type": "input", "hover": "mouseover",
    "mouseenter": "mouseover", "mouseleave": "mouseout", "dblclick": "dblclick",
    "doubleclick": "dblclick", "sleep": "wait", "advance": "wait", "tick": "wait",
}
OBSERVE_FIXED = ("text", "class", "hidden", "value", "count")
_ATTR_RE = re.compile(r"^attr:[A-Za-z_][A-Za-z0-9_:.-]{0,40}$")
_FORBIDDEN_MARKUP = re.compile(r"<\s*(script|iframe|object|embed|link|meta|base)\b|\bon[a-z]+\s*=|javascript:", re.I)
# ``:contains`` and friends are jQuery-only selectors that querySelector rejects.
_BAD_SELECTOR = re.compile(r"[\x00-\x1f]|:contains\(|:eq\(|:first\b|:last\b|:visible|:hidden")


def _check_selector(sel: str, *, allow_empty: bool) -> str:
    if not isinstance(sel, str):
        raise ValueError("selector must be a string")
    sel = sel.strip()
    if not sel:
        if allow_empty:
            return sel
        raise ValueError("selector is required")
    if len(sel) > MAX_SELECTOR_LEN:
        raise ValueError("selector too long")
    if _BAD_SELECTOR.search(sel):
        raise ValueError("use a plain CSS selector (no jQuery-only pseudo-classes)")
    return sel


class ScenarioStep(BaseModel):
    action: Literal[
        "click", "dblclick", "input", "change", "keydown", "keyup", "focus", "blur",
        "submit", "mouseover", "mouseout", "wait",
    ]
    selector: str = ""
    value: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def _alias(cls, data: Any) -> Any:
        if isinstance(data, dict) and isinstance(data.get("action"), str):
            a = data["action"].strip().lower()
            data = {**data, "action": _ACTION_ALIASES.get(a, a)}
            if data.get("value") is not None and not isinstance(data["value"], str):
                data["value"] = str(data["value"])
        return data

    @model_validator(mode="after")
    def _check(self) -> "ScenarioStep":
        if self.action == "wait":
            ms = self.value if self.value not in (None, "") else "0"
            if not ms.isdigit() or int(ms) > 60_000:
                raise ValueError("wait needs a value of 0..60000 (milliseconds)")
            return self
        self.selector = _check_selector(self.selector, allow_empty=False)
        if self.value is not None and len(self.value) > MAX_VALUE_LEN:
            raise ValueError("step value too long")
        if self.action == "input" and self.value is None:
            raise ValueError("input needs a value")
        return self


class ScenarioObserve(BaseModel):
    selector: str
    what: str

    @model_validator(mode="before")
    @classmethod
    def _alias(cls, data: Any) -> Any:
        if isinstance(data, dict) and isinstance(data.get("what"), str):
            w = data["what"].strip()
            low = w.lower()
            if low in ("textcontent", "innertext"):
                w = "text"
            elif low in ("classes", "classname", "class_name"):
                w = "class"
            elif low in ("visible", "visibility", "display"):
                w = "hidden"
            elif low.startswith(("attr:", "attribute:")):
                w = "attr:" + w.split(":", 1)[-1].strip()
            data = {**data, "what": w if w.startswith("attr:") else w.lower()}
        return data

    @model_validator(mode="after")
    def _check(self) -> "ScenarioObserve":
        self.selector = _check_selector(self.selector, allow_empty=False)
        if self.what not in OBSERVE_FIXED and not _ATTR_RE.match(self.what):
            raise ValueError("observe.what must be text|class|hidden|value|count|attr:<name>")
        return self


class Scenario(BaseModel):
    """One replayable interaction on a fixture page."""

    name: str = Field(min_length=1, max_length=120)
    html: str = FROM_PROJECT  # "from_project" or a small markup fragment
    page: Optional[str] = None  # project HTML file used when html == "from_project"
    steps: list[ScenarioStep] = Field(min_length=1, max_length=MAX_STEPS)
    observe: list[ScenarioObserve] = Field(min_length=1, max_length=MAX_OBSERVE)

    @model_validator(mode="after")
    def _check(self) -> "Scenario":
        h = self.html.strip()
        if h != FROM_PROJECT:
            if not h:
                raise ValueError("html must be 'from_project' or markup")
            if len(h) > MAX_FIXTURE_CHARS:
                raise ValueError("fixture markup too large")
            if _FORBIDDEN_MARKUP.search(h):
                raise ValueError("fixture markup may not contain scripts, handlers or external references")
        self.html = h
        if self.page is not None:
            p = self.page.replace("\\", "/").strip()
            if not p or p.startswith("/") or ".." in p.split("/") or len(p) > 255:
                raise ValueError("invalid page path")
            self.page = p
        return self


class BehaviorUnit(BaseModel):
    name: str
    file: str
    signature: str
    description: str
    input_domain: list[ParamDomain] = Field(default_factory=list)
    pure: bool
    # ``function`` units are differentially tested by calling them with generated
    # inputs; ``dom`` units are replayed as ``scenarios``. Defaults keep specs
    # stored before DOM verification valid and round-trip unchanged.
    kind: Literal["function", "dom"] = "function"
    scenarios: list[Scenario] = Field(default_factory=list, max_length=MAX_SCENARIOS)


class BehaviorSpec(BaseModel):
    summary: str
    cause_of_death: list[str]
    dependencies: list[str]
    deprecated: list[DeprecatedHit]
    units: list[BehaviorUnit]
