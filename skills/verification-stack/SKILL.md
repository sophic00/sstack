---
name: verification-stack
description: >-
  Manual /verification-stack only. Design a layered testing and verification
  stack (types, snapshots, property/stateful, concurrency, DST, BMC, formal,
  fuzz, mutation, and regression corpus).
disable-model-invocation: true
---

# Verification Stack

Design a defense-in-depth verification stack for high-assurance software without duplicating tools or bloating production code.

## Selection principles

- **Justified layers only:** Add a layer only for real failure modes in the system (skip formal/DST/concurrency layers on simple CRUD apps).
- **One strong tool per layer:** Never stack overlapping tools in the same layer (e.g., use Lean 4 without duplicating Verus/Creusot; use `shuttle` without `loom` if `unsafe`/custom atomics are banned).
- **Excluded from prod LOC caps:** Verification, test, simulation, model, fuzz, and mutation code never counts against sprint production-LOC budgets.
- **Machine RAM discipline:** Run heavy builds, fuzzers, Kani, TLC, `cargo-mutants`, or `lake build` under `agent-run <cmd>` with bounded parallelism.

## The 9 Verification Layers

| # | Layer | Purpose & Concrete Tools (Adapt to Stack) |
|---|---|---|
| 1 | **Type-level & strict lints** | Make illegal states unrepresentable: typestates/newtypes (`Unverified`/`Verified`), boundary parsing, `#![forbid(unsafe_code)]`, strict compiler/linter denies (`clippy` `pedantic`, `unwrap_used`, `expect_used`, `indexing_slicing`, `panic`, `arithmetic_side_effects`; TS strict mode). |
| 2 | **Unit, snapshot & differential** | Deterministic unit tests; golden byte/schema snapshots (`insta`); differential checks across targets (`native` vs `wasm32`), reference oracles, or external tools (e.g. `ffmpeg` vs JS parser). |
| 3 | **Property-based & stateful** | Dynamic generators (`tc.draw`), stateful `state_machine` and `concurrent_state_machine` models with automatic failure-DB replay (Hegel / `hegeltest`, QuickCheck, Hypothesis, fast-check). |
| 4 | **Concurrency permutation** | Randomized async/lock schedule exploration strictly on shared-state modules (e.g. `shuttle` for Rust relays/stores). |
| 5 | **Deterministic Simulation Testing (DST)** | Seed-reproducible simulator with injectable faults (drops, reorder, dup, asymmetric RTT, partitions/heals, crashes, disk corruption, Byzantine actors), continuous per-tick invariant oracles, and trace snapshots. |
| 6 | **Bounded Model Checking (BMC)** | Direct code-level proofs of zero panics, overflows, or OOB slices up to bounded sizes (e.g. Kani, CBMC) bridging formal models to real code. |
| 7 | **Formal model checking & proofs** | TLA+ (TLC) for concurrent interleavings, quorum, backpressure, and liveness; Lean 4 for unbounded math invariants (soundness, semilattice, quorum intersection). Use `../formal-verification/SKILL.md` for project-local verify skills and `../statechart/SKILL.md` to run/visualize TLC & Lean 4. |
| 8 | **Fuzzing & scoped mutation** | Byte-level ingress/parser fuzzers + stateful `handle(Event)` fuzzers (`cargo-fuzz`); scoped mutation audits (`--in-diff` on changes + full audit on critical core/wire modules, e.g. `cargo-mutants`) proving tests kill real mutants. |
| 9 | **E2E, soak/chaos & regression corpus** | Multi-actor soak/chaos matrices (2/4/8+ peers under packet loss, kills, hostile inputs) and scripted E2E (Playwright or `../app-verification/SKILL.md`). **Antithesis Bombadil** (autonomous property-based UI testing via Chromium CDP or TUI using weighted action generators + LTL temporal properties): use when complex state lives in a single-page web UI or TUI; skip when state is already verified in a pure core engine or multi-peer/cross-browser E2E is the primary risk. **Mandatory rule:** every counterexample from PBT, DST seeds, concurrency schedules, BMC, TLC, fuzzing, mutation, Bombadil, or E2E becomes a permanent named regression test (`tests/regressions/`). |

## Scheduling dedicated `0 prod LOC` verification sprints

When used with `../sprint-planner/SKILL.md`, insert standalone `0 prod LOC` verification sprints at key phase boundaries:
1. **Before distributed/concurrent code:** Build the **DST harness** and **TLA+ / Lean 4 specs** first so every later feature sprint ships with simulation scenarios and checked invariants.
2. **Alongside core codecs/math:** Run **Lean 4** and **Kani BMC** on wire codecs, Merkle/bitmap logic, and bounds-critical math right after the module lands.
3. **Hardening phase after features:** Run **byte + stateful fuzzing**, **scoped mutation audit**, and **multi-peer soak/chaos matrices**, locking every failure into the permanent regression corpus.
