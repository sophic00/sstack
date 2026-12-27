---
name: formal-verification
description: >-
  Manual /formal-verification only. Create or maintain a project-local formal
  verification skill (TLA+, SMT/Z3, code-level verifier, property testing, or
  Lean 4) for concurrency, retries, state machines, parsers, or high-stakes
  invariants that tests rarely reach.
disable-model-invocation: true
---

# Formal Verification

Prove high-stakes properties across every case in scope (not just the cases someone thought to test), and keep models honest as code evolves.

## Route the mode

1. Search the repository for an existing project-local formal verification skill (under `.agents/skills/` or `.claude/skills/` that runs a model checker, prover, or code-level verifier against named code).
2. **None exists (or user wants a new property/area verified):** Read `../skill-creator/SKILL.md` (since `skill-creator` is not auto-loaded) and `references/create.md`, then follow the creation flow end to end.
3. **One exists (and user wants to sync/recheck after code changes):** Read `references/maintain.md` and run the drift-vs-bug maintenance pass.
4. Whenever working with TLA+ models or Lean 4 proofs, use `../statechart/SKILL.md` to run TLC / Lean 4 and visualize state graphs, shortest bug paths, and proof trees.
