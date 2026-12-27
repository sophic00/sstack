# Create a Formal Verification Skill

Tests check the cases someone thought to write. Formal verification checks every case in a stated scope: every interleaving in a model, every input up to a bound, or every input. Find the part of the repo where that matters most, verify one property of it, and leave a project-local skill (`.agents/skills/verify-formal-<area>/`) that lets the next agent recheck changes cold, without needing to learn the verification language.

## 1. Choose the target from the code

Answer from the codebase; ask the user only what you cannot observe. If the user named an area or bug, start there.

Pick a promise the code makes where a break harms users and tests rarely reach the failure case (concurrency/races, retries/idempotency, state machines, parsers, unsafe code, consensus/locking). Pick the strongest such target in the repo, not the easiest one.

## 2. Let the question choose the tool

Pick the lowest-cost tool that answers the question honestly:
- **Bad ordering of concurrent/async events:** model checker over a small faithful model — **TLA+ (TLC)** is the default in any language.
- **Code-level invariant for all inputs up to a bound** (memory safety, overflow, data-structure invariant): code-level verifier or SMT solver (e.g. Kani, CBMC, Z3). If none exists for the language, say so and test the real code with property-based/generated inputs rather than a hand model of a pure function.
- **Unbounded property that must hold at every size:** proof assistant (e.g. Lean 4).

Prefer a tool developers in this repo can install and run reproducibly, and explain why you chose it.

## 3. Quality bar

- **True to the code:** every part of the model/proof points to real `file:line` code a reviewer can open. One indivisible step in the verification must be one indivisible step in the code. Use this repo's real names.
- **Able to fail:** a check you have never seen fail proves nothing. Demonstrate every property failing on a broken variant (e.g. removed guard or reordered step).
- **Findings stay findings:** if current code breaks the property, report the counterexample in the code's own terms. Never weaken the property or model to make it pass, and do not edit product code unless asked.
- **Honest about scope:** state explicitly what is verified, under what bounds and assumptions, and what is excluded.
- **Readable without the tool:** state the property and user harm in one plain sentence each; narrate any counterexample as steps in the code's words.
- **Cheap to rerun:** one command, reproducible tool version, fast enough to run on every relevant edit.
- **Kept in step with the code:** record exact covered files/functions and the VCS **sync commit** at which you confirmed the verification matches the code.

## 4. Generate the project-local verify skill

Read `../../skill-creator/SKILL.md` first (not auto-loaded) for frontmatter, progressive-disclosure, and cut-pass rules, and validate the generated skill with `python3 ~/.agents/skills/skill-creator/scripts/quick_validate.py .agents/skills/verify-formal-<area>`.

Write `.agents/skills/verify-formal-<area>/SKILL.md` with valid YAML frontmatter (`name` + `description` naming the covered area and trigger). From the skill alone, a cold-start agent must be able to:
- tell whether a change touches verified code (explicit coverage list + sync commit),
- run the check with one real command (no placeholders),
- distinguish a real bug from a modeling error,
- update the verification when behavior intentionally changes, advancing the sync commit only after confirming correspondence.

**For TLA+ or Lean 4:** instruct the generated skill to invoke the `statechart` skill (`~/.agents/skills/statechart/SKILL.md` by name — never copy its internal scripts, flags, or paths into the generated skill). `statechart` renders Mermaid state graphs, shortest bug paths in plain words, and Lean 4 lemma/proof trees.

## 5. Prove it before handoff

Follow the generated skill once as a cold-start agent on a scratch change that breaks the property in the real code. Confirm the check catches the break. Then revert the scratch change and confirm the check returns to its baseline (passing, or failing only on findings you report). Never hand off an unexecuted verification skill.

## 6. Hand off

Report: what you verified, tool chosen and why, bounds/assumptions, plain-English findings, exact rerun command, what is not covered, and mention `/formal-verification` (maintain mode) for keeping it in sync after future code changes.
