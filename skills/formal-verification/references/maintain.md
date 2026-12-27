# Maintain a Formal Verification Skill

A formal check proves a property of what it describes. When code changes and the verification does not, the check can stay green while describing code that no longer exists — the most dangerous false positive. This upkeep pass brings project-local formal verification back into step with current code after merges, refactors, or edits that skipped rechecking.

## Outcomes (per check)

- **in sync:** no change since sync commit alters what the check describes, and the check passes.
- **updated:** code changed, verification now describes current code, and the check passes (and still catches an injected break).
- **bug:** verification accurately describes current code, and the code breaks the property (real bug, not drift).
- **blocked:** could not bring into sync or run — state exact reason.

*(A check can be both **updated** and **bug**: updating the model to match new code exposes a real bug.)*

## Edit scope

Edit **only** verification artifacts (models, harnesses, properties, and the project-local verify skill). **Never edit product code** unless explicitly asked. Never weaken a property or model to make a failing check pass.

## Pass

1. **Locate checks.** Read the project-local formal verify skill(s). Collect: property, covered files/functions, bounds/assumptions, run command, and recorded sync commit. If none exists, switch to `create.md`. If no sync commit is recorded, fall back to the last commit touching the verification files and say so.
2. **Run as-is.** Run each check once before editing and record the result. Do not classify failures as drift vs bug yet — a green pass only proves the old description still holds.
3. **Read every change to covered code.** Diff covered files from sync commit to HEAD (`jj diff` / `git diff` + commit messages). Also check for renamed, split, or moved functions and **new** code writing to guarded state. Classify each change:
   - **No effect:** formatting, comments, or uncovered paths (verify against the model/harness, not just commit messages).
   - **Verification drifted:** an indivisible step split into two, a branch/check moved, a new path reaches guarded state, or a value range changed → model/harness must update.
   - **Intentional promise change:** explicit evidence (docs, tests, changelog, commit message) shows the contract changed → property must update, citing that evidence.
   - **Possible broken promise:** behavior changed with no evidence of intentional contract change → treat subsequent failure as a bug candidate.
4. **Update from code, not from the result.** Update the model/harness so every changed part maps to current `file:line` code (preserving atomicity boundaries) *before* rerunning. Never tweak the model merely to get green. Keep bounds unless the change makes them invalid (and flag any bound reduction explicitly).
5. **Rerun and judge:**
   - **Pass:** prove the updated check can still fail by temporarily injecting a break in the new code (e.g. removing a new guard or reordering a step), verifying the check catches it, then reverting the scratch break.
   - **Fail:** replay the counterexample step by step against real code. If a step is impossible in code, fix the modeling error and note what was wrong. If every step is reachable in code, it is a **bug**: identify the introducing commit, narrate the counterexample in code terms, state user harm in one sentence, and optionally add a cheap repro in the report (without committing it to product code).
6. **Update the verify skill.** Update covered paths, commands, bounds, assumptions, and advance the sync commit (never advance sync commit for a `blocked` check). Re-run the verify skill's own instructions once to confirm every step executes cleanly.

## Report

For each check, state:
- Outcome and commits inspected;
- What changed in the verification and why (code shape vs intentional promise change with evidence);
- Rerun result and the injected break that proved it can still fail;
- Every bug in plain words (counterexample steps, harm, introducing commit) — explicitly distinguishing **drift** vs **real bug** (and calling out when an old green pass was on a stale model);
- Remaining uncovered code/gaps.

Keep verification updates in their own commit/change separate from any product bug fix.
