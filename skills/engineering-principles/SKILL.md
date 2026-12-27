---
name: engineering-principles
description: >-
  Engineering rules for design, verification, and simplification. Use on
  non-trivial builds/refactors or triggers: "prove it works", "attack the
  premise", "subtract before you add".
---

# Engineering Principles

Apply the principles relevant to the task. Keep concrete choices visible; never recite principles that didn't change a decision.

## Verification & Debugging

- **Prove It Works.** Verify every outcome against the real artifact (run it, inspect written values, check the real diff). Proxies ("it compiles", mtimes, self-reports) do not count.
- **Test Behavior, Not Implementation.** A test must fail when observable behavior breaks and pass when internals refactor cleanly. Drive public interfaces with concrete inputs and assert error types callers branch on, not message prose.
- **Sequence Work into Verifiable Units.** Bracket steps: known-good state → one small change → run check → proceed (failing test before fix, subtraction before reshape).
- **Fix Root Causes / Attack the Premise.** Trace upstream to the first wrong decision instead of hiding invalid states with guards/retries; when two fixes sharing an assumption fail the same check, test that premise directly. (Use `../debug/SKILL.md` for full debugging/forensics.)
- **Explain the Number.** State threshold, noise floor, run count, spread, and profiled limiter together before trusting any benchmark. (Use `../perf/SKILL.md`.)

## Architecture

- **Foundational Thinking.** Nail core data structures, types, dominant access patterns, and shared-state boundaries before writing feature logic.
- **Model the Domain.** Encode stateful or branchy logic in discriminated unions, state machines, tables, or reducers rather than scattered booleans or growing `if/else` chains.
- **Type System Discipline.** Make illegal states unrepresentable: brand shared primitives, narrow external data into typed models at boundaries, exhaust variants, and derive types from authoritative schemas.
- **Boundary Discipline.** Validate and handle untrusted data at system edges (CLI, config, env, network, DB, external APIs); inside, trust internal types without defensive nil checks. Keep business logic pure behind thin adapters.
- **Make Operations Idempotent.** Converge to the same end state across retries or mid-run crashes (derive from observed state, mark stale artifacts, write-temp-then-rename).
- **Separate Before Serializing Shared State.** Eliminate concurrent sharing first (separate worktree/file/key per actor, merge on read); add locks/CAS only when one shared writer is a real invariant.
- **Migrate Callers Then Delete Legacy APIs.** For internal APIs, migrate all callers and delete legacy shims and obsolete tests in the same wave.

## Simplicity & Design

- **Subtract Before You Add.** Delete dead code, unused paths, and redundant validators *first*, then build on the simpler base. Design for observed usage, not speculative edge cases.
- **Laziness Protocol & Minimize Reader Load.** Consolidate repeated logic behind one source of truth, collapse one-caller wrappers, and shrink state scope (returns > locals > fields > module > global). A reader should trace where X comes from in <30 seconds.
- **Pin Before Refactoring.** Pin current behavior with a characterization test or equivalence check first (typecheck/lint are not a pin). Revert any refactor that raises reader load.
- **Redesign From First Principles & Outcome Execution.** When adding requirements or doing planned rewrites, reshape toward the clean target architecture across types, callers, and docs instead of bolting on compatibility shims.
- **Exhaust the Design Space (Throwaway Prototypes).** For novel UI or architectural forks with no precedent, build 2–3 cheap throwaway variants behind one switcher in a scratch dir, compare screenshots/timings, decide, then discard scratch code before building for real.
- **Build the Lever.** For repetitive edits or checks, do one unit by hand, then write the smallest rerunnable script/codemod (never a framework).
- **Experience First.** When convenience conflicts with user/caller/maintainer experience, pick the cleaner experience; ship fewer polished capabilities over rough ones.
- **Encode Lessons in Structure.** Repeated instructions belong in types, lints, or tests — not prose. (Use `../correct/SKILL.md`.)
