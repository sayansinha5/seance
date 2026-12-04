"""Report stage: Tombstone + Birth Certificate (Req 5.1, 5.3, 5.4; design Property 14).

``build_report`` reads a finished verification from the database and stores one
``reports`` row (Markdown + structured JSON + public slug). Calling it again
for the same summon (verify retry) rewrites the content and keeps the slug, so
shared links stay valid.

The report is public, so it deliberately contains only: project name, type,
spec-derived analysis (cause of death, dependencies, deprecated API hits with
file/line), generated file *paths*, per-unit outcomes and the counterexamples
(required by Req 5.4). It never contains the session id, source reference
(URL / upload name), source or generated file contents, or ``failure_reason``.
Strings that look like credentials are redacted. Every untrusted string is
escaped before it reaches Markdown, or placed in a code fence that cannot be
closed by its own content.
"""

from __future__ import annotations

import json
import re
import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import GeneratedFile, Report, Summon, VerificationResult
from .score import compute_equivalence_score
from .spec_models import BehaviorSpec

SLUG_BYTES = 8  # secrets.token_urlsafe(8) -> 11 chars, fits VARCHAR(16)
SLUG_ATTEMPTS = 10
MAX_TEXT = 500
MAX_VALUE_CHARS = 4000

MODERN_STACK = {
    "python2": "Python 3",
    "jquery": "Modern JavaScript (ES modules)",
}
LEGACY_LABEL = {"python2": "Python 2", "jquery": "jQuery-era JavaScript"}
DEATH_ERA = {
    "python2": "c. 2008-2020 (Python 2 reached end of life on 2020-01-01)",
    "jquery": "c. 2006-2016 (jQuery-era DOM scripting, before ES modules and component frameworks)",
}

_SECRET_RE = re.compile(
    r"(sk-[A-Za-z0-9_\-]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}"
    r"|AIza[0-9A-Za-z_\-]{30,}|xox[abprs]-[A-Za-z0-9\-]{10,}"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)"
    r"|(?i:bearer)\s+[A-Za-z0-9._\-]{20,})"
)
_MD_SPECIALS = re.compile(r"([\\`*_{}\[\]()#+!|~>])")


# ---------------------------------------------------------------- slug
def new_slug() -> str:
    return secrets.token_urlsafe(SLUG_BYTES)


def _unique_slug(session: Session) -> str:
    for _ in range(SLUG_ATTEMPTS):
        slug = new_slug()
        if session.scalar(select(Report.id).where(Report.slug == slug)) is None:
            return slug
    raise RuntimeError("could not allocate a unique report slug")


# ------------------------------------------------------------ sanitizing
def redact(text: str) -> str:
    return _SECRET_RE.sub("[REDACTED]", text)


def _clean(value: Any, limit: int = MAX_TEXT) -> str:
    """Plain-text version: redacted, single-line, bounded."""
    s = redact(str(value if value is not None else ""))
    s = re.sub(r"[\x00-\x1f\x7f]+", " ", s).strip()
    return s if len(s) <= limit else s[:limit] + "..."


def md_escape(value: Any, limit: int = MAX_TEXT) -> str:
    """Escape untrusted text for inline Markdown (also neutralizes HTML)."""
    s = _clean(value, limit)
    s = s.replace("&", "&amp;").replace("<", "&lt;")
    return _MD_SPECIALS.sub(r"\\\1", s)


def _redact_json(value: Any) -> Any:
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, list):
        return [_redact_json(v) for v in value]
    if isinstance(value, dict):
        return {redact(str(k)): _redact_json(v) for k, v in value.items()}
    return value


def _fenced(text: str, lang: str = "json") -> str:
    """Code fence longer than any backtick run inside ``text``."""
    longest = max((len(m) for m in re.findall(r"`+", text)), default=0)
    fence = "`" * max(3, longest + 1)
    return f"{fence}{lang}\n{text}\n{fence}"


def _dump(value: Any) -> str:
    s = json.dumps(_redact_json(value), sort_keys=True, ensure_ascii=True, default=str)
    return s if len(s) <= MAX_VALUE_CHARS else s[:MAX_VALUE_CHARS] + "...(truncated)"


# ------------------------------------------------------------- data
def _load_spec(summon: Summon) -> Optional[BehaviorSpec]:
    row = summon.behavior_spec
    if row is None:
        return None
    try:
        return BehaviorSpec.model_validate(row.spec_json)
    except Exception:  # noqa: BLE001 - malformed spec: report without analysis
        return None


def _collect(session: Session, summon: Summon) -> dict[str, Any]:
    spec = _load_spec(summon)
    results = session.scalars(
        select(VerificationResult)
        .where(VerificationResult.summon_id == summon.id)
        .order_by(VerificationResult.id)
    ).all()
    paths = sorted(
        session.scalars(
            select(GeneratedFile.path).where(GeneratedFile.summon_id == summon.id)
        ).all()
    )

    units: list[dict[str, Any]] = []
    counterexamples: list[dict[str, Any]] = []
    for r in results:
        ces = sorted(r.counterexamples, key=lambda c: c.id)
        units.append(
            {
                "name": _clean(r.unit_name, 255),
                "outcome": r.outcome,
                "examples_run": r.examples_run,
                "skip_reason": _clean(r.skip_reason) if r.skip_reason else None,
                "counterexamples": len(ces),
            }
        )
        for c in ces:
            counterexamples.append(
                {
                    "unit": _clean(r.unit_name, 255),
                    "input": _redact_json(c.input_json),
                    "legacy_output": _redact_json(c.legacy_output),
                    "modern_output": _redact_json(c.modern_output),
                    "repaired": bool(c.repaired),
                }
            )

    score = compute_equivalence_score([r.outcome for r in results])
    tested = sum(1 for r in results if r.outcome != "skipped")
    legacy = summon.legacy_type
    return {
        "tombstone": {
            "name": _clean(summon.name, 255),
            "type": legacy,
            "type_label": LEGACY_LABEL.get(legacy, legacy),
            "summary": _clean(spec.summary, 2000) if spec else "",
            "cause_of_death": [_clean(c) for c in spec.cause_of_death] if spec else [],
            "obsolete_tech": {
                "dependencies": [_clean(d, 255) for d in spec.dependencies] if spec else [],
                "deprecated_apis": [
                    {
                        "file": _clean(d.file, 255),
                        "line": d.line,
                        "api": _clean(d.api, 255),
                        "note": _clean(d.note),
                    }
                    for d in spec.deprecated
                ]
                if spec
                else [],
            },
            "death_era": DEATH_ERA.get(legacy, "unknown"),
        },
        "birth_certificate": {
            "modern_stack": MODERN_STACK.get(legacy, "unknown"),
            "files_generated": paths,
            "equivalence_score": score,
            "units_tested": tested,
            "units": units,
            "repaired_units": [u["name"] for u in units if u["outcome"] == "repaired"],
            "diverged_units": [u["name"] for u in units if u["outcome"] == "diverged"],
            "skipped_units": [
                {"name": u["name"], "reason": u["skip_reason"]}
                for u in units
                if u["outcome"] == "skipped"
            ],
            "counterexamples": counterexamples,
            "counterexamples_repaired": sum(1 for c in counterexamples if c["repaired"]),
        },
    }


# ---------------------------------------------------------- markdown
def render_markdown(data: dict[str, Any]) -> str:
    t, b = data["tombstone"], data["birth_certificate"]
    e = md_escape
    out: list[str] = [f"# Tombstone of {e(t['name'], 255)}", ""]
    out += [f"- **Type:** {e(t['type_label'])}", f"- **Death era:** {e(t['death_era'])}", ""]
    if t["summary"]:
        out += [e(t["summary"], 2000), ""]

    out += ["## Cause of death", ""]
    out += [f"- {e(c)}" for c in t["cause_of_death"]] or ["- Not determined."]
    out.append("")

    deps = t["obsolete_tech"]["dependencies"]
    out += ["## Obsolete tech", "", "**Dependencies**", ""]
    out += [f"- {e(d, 255)}" for d in deps] or ["- None found."]
    out += ["", "**Deprecated APIs**", ""]
    dep = t["obsolete_tech"]["deprecated_apis"]
    out += [
        f"- `{_clean(d['file'], 255).replace('`', '')}`:{int(d['line'])} "
        f"{e(d['api'], 255)}: {e(d['note'])}"
        for d in dep
    ] or ["- None found."]
    out.append("")

    out += [
        "# Birth Certificate",
        "",
        f"- **Modern stack:** {e(b['modern_stack'])}",
        (
            f"- **Equivalence Score:** not measured ({b['units_tested']} units tested)"
            if b["equivalence_score"] is None
            else f"- **Equivalence Score:** {b['equivalence_score'] * 100:.0f}% "
            f"({b['units_tested']} unit(s) tested)"
        ),
        f"- **Units skipped:** {len(b['skipped_units'])}",
        f"- **Files generated:** {len(b['files_generated'])}",
        "",
    ]
    out += [f"  - {_code(p)}" for p in b["files_generated"]]
    if b["files_generated"]:
        out.append("")

    out += ["## Units", ""]
    if b["units"]:
        out += ["| Unit | Outcome | Examples | Note |", "| --- | --- | --- | --- |"]
        out += [
            f"| {e(u['name'], 255)} | {e(u['outcome'])} | {int(u['examples_run'])} | "
            f"{e(u['skip_reason'] or '')} |"
            for u in b["units"]
        ]
    else:
        out.append("No units were verified.")
    out.append("")

    if b["diverged_units"]:
        out += ["## Diverged units (not fixed)", ""]
        out += [f"- {e(n, 255)}" for n in b["diverged_units"]] + [""]
    if b["repaired_units"]:
        out += ["## Repaired units", ""]
        out += [f"- {e(n, 255)}" for n in b["repaired_units"]] + [""]
    if b["skipped_units"]:
        out += ["## Skipped units", ""]
        out += [f"- {e(s['name'], 255)}: {e(s['reason'] or 'no reason recorded')}" for s in b["skipped_units"]]
        out.append("")

    ces = b["counterexamples"]
    out += [
        "## Counterexamples",
        "",
        f"{len(ces)} found, {b['counterexamples_repaired']} repaired.",
        "",
    ]
    for i, c in enumerate(ces, 1):
        status = "repaired" if c["repaired"] else "not repaired"
        out += [
            f"### {i}. {e(c['unit'], 255)} ({status})",
            "",
            "Input:",
            _fenced(_dump(c["input"])),
            "Legacy output:",
            _fenced(_dump(c["legacy_output"])),
            "Modern output:",
            _fenced(_dump(c["modern_output"])),
            "",
        ]
    return "\n".join(out).rstrip() + "\n"


def _code(text: str) -> str:
    s = _clean(text, 255).replace("`", "")
    return f"`{s}`"


# ------------------------------------------------------------ build
def build_report(session: Session, summon_id: str) -> Report:
    """Build and persist (create or update) the report for ``summon_id``; commits."""
    summon = session.get(Summon, summon_id)
    if summon is None:
        raise LookupError("summon not found")

    data = _collect(session, summon)
    data["generated_at"] = datetime.now(timezone.utc).replace(tzinfo=None).isoformat() + "Z"
    markdown = render_markdown(data)

    for _ in range(SLUG_ATTEMPTS):
        report = session.scalar(select(Report).where(Report.summon_id == summon_id))
        if report is None:
            report = Report(summon_id=summon_id, slug=_unique_slug(session))
            session.add(report)
        data["slug"] = report.slug
        report.markdown = markdown
        report.data_json = data
        try:
            session.commit()
            return report
        except IntegrityError:  # slug (or concurrent summon) collision: retry
            session.rollback()
    raise RuntimeError("could not persist report")
