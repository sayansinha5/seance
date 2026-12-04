# Séance spec (derived digest)

Source of truth: `specs_list/requirements.md`, `specs_list/design.md`, `specs_list/tasks.md`. This file is a short summary only.

## Requirements
1 Summon (GitHub URL / zip, limits 200 files / 8 MB, type detection, 3 demo picks) · 2 Autopsy (Behavior Spec, schema retry ×2, edit/approve) · 3 Resurrection (py3 / ES modules, lint repair ×3, zip download) · 4 Differential PBT in Sandbox (≥100 examples, shrinking, repair ×3, Equivalence Score) · 5 Tombstone/Birth Certificate report · 6 Graveyard · 7 SSE candle progress · 8 LLM env config · 9 Haunted UI · 10 Safety (sandbox, safe extraction, 5/hour rate limit, restart → `failed: interrupted`) · 11 Repo/Kiro deliverables · 12 Static Landing page at `/`.

## Design decisions
- Pipeline states: `summoned → autopsy → autopsy_complete → resurrecting → verifying → resurrected | failed`.
- LLM never writes test code; it emits strategy descriptors mapped to Hypothesis/fast-check.
- MySQL tables: summons, source_files, behavior_specs, generated_files, verification_results, counterexamples, reports, events.
- Events persisted for SSE replay via `?after=<id>`.

## Task order
1 scaffolding → 2 DB → 3 LLM → 4 Summon → 5 Events/SSE → 6 Autopsy → 7 Sandbox → 8 Resurrection → 9 Verification → 10 Report → 11 checkpoint → 12 Frontend foundation → 13 Frontend features → 14 Demo corpses/Kiro docs → 15 final checkpoint.
