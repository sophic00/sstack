---
name: sprint-planner
description: >-
  Manual /sprint-planner only. Break multi-session work into small (under 1k
  prod LOC) independently testable sprints with heavy verification layers
  tracked in local SPRINT_PLAN.md.
disable-model-invocation: true
---

# Sprint Planner

Break multi-session work into small, verifiable sprints tracked in `SPRINT_PLAN.md`. **Skip for** small/medium fixes, single-session plans (use `/plan`), direct questions, or "just do it".

## Core rules

- **Granular prod-LOC budget:** Target **~250–800 production LOC** per sprint (`< 1k` prod LOC normal, `1.5–2k` prod LOC max worst case). Each sprint owns one independently testable component. Test, property-based, simulation, concurrency, snapshot, BMC, TLA+, Lean 4, fuzz, and mutation code are **never** counted against or cramped by this cap.
- **Verification-first sequencing:** Group sprints into **Phases**. Place early risk-retirement spikes before full machinery, schedule dedicated **`0 prod LOC` verification sprints** (DST harness, TLA+/Lean specs, BMC, fuzz/mutation/soak hardening) before or after high-risk phases, and attach concrete **Verification Focus** to every sprint.
- **No code before approval:** Never edit code until the user approves that specific sprint ("go", "approved", "lgtm", "looks good", "start", "start sprint N", 👍; if unsure, ask `"Ready for me to start Sprint N?"`). Discussing, questioning, or revising sprint details never counts as approval to start coding.
- **Plain English, no code:** Describe goals, scope, approach, and verification gates in plain words (no code blocks, diffs, or function bodies; 3–5 line interface/schema/CLI sketches allowed *only* under `Decisions needed` when prose is ambiguous).
- **Never guess & one sprint at a time:** Put open choices under `Decisions needed`. Implement only the approved sprint, verify all gates, then stop and confirm before the next.
- **Revisions & questions:** On plan edits, update `SPRINT_PLAN.md`, re-present only affected sprints (reset to `planned`), and wait again.

## State file (`SPRINT_PLAN.md`)

- **Location & exclude first:** `<project-root>/SPRINT_PLAN.md` (`git rev-parse --show-toplevel 2>/dev/null || pwd`). In git or colocated `jj` repos, resolve `git rev-parse --git-path info/exclude` and append `/SPRINT_PLAN.md` and `/SPRINT_PLAN.*.archived.md` (if missing) **before** writing the file so `jj` does not auto-snapshot it. Never use `.gitignore` or `git add`; if `jj` already tracked it, run `jj file untrack SPRINT_PLAN.md`.
- **Always persist:** Update the file immediately on breakdown, edits, approval, or completion — never keep plans only in chat.
- **Resume first:** If an incomplete `SPRINT_PLAN.md` exists (`Status: in-progress` or any sprint not `done`), show the sprint index and ask which sprint to resume instead of starting fresh. Start a new plan only after the user confirms the old one is obsolete (archive to `SPRINT_PLAN.<date>.archived.md`).

```markdown
# <Project> — Granular Sprint Implementation & Verification Plan
Goal: <one-line> (target ~250–800 prod LOC/sprint, <1k normal, 1.5–2k max; test/verification code excluded)
Created: <YYYY-MM-DD> | Updated: <YYYY-MM-DD> | Status: in-progress | complete

## Verification Layers
- <Layer>: <selected tool/gate and scope; see ../verification-stack/SKILL.md>
- **LOC Budget Rule:** `Est. Prod LOC` counts production code only.

## Sprint Index
| # | Phase | Name | Est. Prod LOC | Status | Verification Focus |
|---|-------|------|---------------|--------|--------------------|
| 1 | 1: Core | ... | ~400 | planned | Unit + PBT + strict lints |

## Phase 1 — <Phase Name>
### Sprint 1: <Name> — Status: planned | approved | in-progress | done | blocked
Goal: ... | Scope: <files/areas (~N prod LOC)> | Acceptance: <tests + verifiers + checks> | Decisions made: ...

## Definition of Done (Every Sprint)
- Prod LOC stays within budget (`<1k` normal); verification/test code excluded.
- Required unit, snapshot, property/stateful, concurrency, DST, BMC, formal, or E2E checks pass; any counterexample is locked into `tests/regressions/`.
- Build, strict lints, format checks, and cross-target checks (e.g. `wasm32`) pass with no leaked secrets.
```

## Workflow A — Breakdown

1. Explore read-only. For high-assurance or multi-layer projects, read `../verification-stack/SKILL.md` to design `## Verification Layers` and each sprint's `Verification Focus` (and delegate project-local formal or E2E skill setup to `../formal-verification/SKILL.md` / `../app-verification/SKILL.md`).
2. Propose dependency-ordered, single-component sprints grouped by phase (`~250–800` prod LOC each, plus `0 prod LOC` verification sprints where justified).
3. Exclude and write `SPRINT_PLAN.md` (all `planned`).
4. Present concisely and **STOP**: overall goal + verification stack summary, each sprint's **Name / Prod LOC / What / Verification Focus**, numbered **Decisions needed** (or `"No open decisions — ready to approve?"`), saved path (`./SPRINT_PLAN.md`, excluded), and prompt for edits or `"approved / start sprint 1"`.

## Workflow B — Implement Sprint N

1. Load `SPRINT_PLAN.md` (run Workflow A if missing).
2. Re-present **only** Sprint N (`Goal`, `Scope + Est. Prod LOC`, `Acceptance / Verification Focus`, `Risks`, open decisions) and wait for approval.
3. On approval: mark `approved` -> `in-progress`, implement, and run all required build, lint, test, and verification checks (capping heavy runs with `agent-run <cmd>`). If the user asks to execute an approved sprint unattended, follow `../afk/SKILL.md`.
4. On completion: mark `done`, update `Updated:` and index table, summarize changes + exact verification outputs + next sprint, and ask `"Continue to Sprint N+1, or stop here?"`
5. If blocked or scope shifts (or prod LOC grows past budget): stop, explain plainly, mark `blocked` or propose splitting the sprint, and wait.

## Completion

When all sprints are `done` (or user calls it done): set `Status: complete`, summarize final verification coverage, and leave the excluded file in place.
