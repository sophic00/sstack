---
name: debug
description: >-
  Fix bugs, failing tests, crashes, memory leaks, or CPU spins via root-cause
  debugging, trace/heap forensics, and pragmatic TDD. Use for any bug or test
  failure.
---

# Debug

Every shipped line traces to runtime evidence. Speculative guards or retries are hypotheses, not fixes — revert anything evidence does not justify.

## 1. Reproduce on the real surface first

- Reproduce the defect yourself on the matching surface (CLI, test, running app, or browser) before proposing causes. Ask the user only when you cannot reach the surface.
- If intermittent, tighten conditions, synthesize the trigger, or add temporary instrumentation until it fires reliably.

## 2. Isolate the root cause (binary search, don't guess)

- Form competing hypotheses from code trace and VCS history (`jj log` / `git log`).
- On each pass, run the cheapest check that cuts the remaining search space in half. Read live runtime state instead of theorizing from source alone.
- **Attack the premise:** If two fixes sharing one assumption fail the same check, stop patching. State the shared premise in one sentence and run an observation that directly tests whether it is false.
- **Root cause test:** Ask whether the triggering state should ever exist. If not, a guard, retry, or clamp hides the bug — trace upstream to what produced it and fix all sibling sites.

## 3. Forensics (live symptoms or captured artifacts)

- **Live symptom** (leak, CPU spin, glitch): capture a real signal first (CPU profile, heap snapshot, `perf`/`strace`, or browser/CDP trace) and prove the mechanism before editing.
- **Captured artifact** (`.cpuprofile`, `.json.gz` trace, heap snapshot, spindump): parse large artifacts in a subagent to protect main context; load raw JSON traces/snapshots into **SQLite** (one row per sample/frame/node) to query hot paths, retainer chains, or blocked threads. Map hot frames to `file:symbol:line` and diff before/after pairs when available.
- If asked only for diagnosis, stop here with cited findings and artifact paths.

## 4. Fix with pragmatic TDD

When a cheap local test path exists, make the failure executable before fixing:
1. Pick the narrowest unit, component, or integration suite for the codepath.
2. Add a minimal regression test encoding **intended observable behavior** (not internals) and confirm it fails for the exact bug reason. Cap heavy suites with `agent-run <cmd>`.
3. Apply the smallest root-cause fix and re-run until green.
4. **Skip adding a test when it would be a bad test** (brittle broad mocks, slow E2E infra for a tiny fix, timing flakiness) — use the closest executable regression check instead. Never weaken assertions unless expected behavior changed.

## 5. Verify & deliver

- Re-verify on the **original surface** (unit tests prove a branch, not absence of the live bug).
- When practical, stage the failing regression test before the fix commit.
- **Report:** broken behavior, root cause (`file:line` + mechanism), failing-before command + output, fix summary, and passing-after verification output.
