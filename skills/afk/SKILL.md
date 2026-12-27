---
name: afk
description: >-
  Manual /afk only. Autonomous orchestrator loop for unattended work: implement
  or merge, review, verify under the shared RAM cap, fix, and commit, with a fast
  mode for basic UI edits and parallel jj workspaces.
disable-model-invocation: true
---

# AFK Loop

## Role separation (thin orchestrator)

You coordinate: lock scope, dispatch a fresh subagent per role (**Implementer/Fixer**, **Reviewer**, **Verifier**), enforce gates, and commit. Keep bulk reads, edits, and logs inside subagents. **Do the roles yourself only when the harness has no subagent tool.**

## Pick the mode

State the mode you picked in one line. Fast and parallel can be combined.

- **Normal (default):** run Phases 0-5 for each task.
- **Fast:** use for basic UI edits, or when the user says to go fast or skip review or tests.
  - A basic UI edit changes only copy, layout, spacing, styling, or visibility (no backend, API, schema, auth, or data logic). If it grows, switch to normal and say so.
  - Skip Phases 2 and 3: no tests, review, or screenshots. This overrides the visual check in `GLOBAL.md`. Report the edit as **not tested**.
- **Batch:** use for several non-trivial changes when the user wants speed. Run Phases 2-4 **once** on the combined diff.
- **Parallel:** use for tasks that do not touch the same files. Edit and review side by side, then run Phase 3 **once** on the merged result. Run dependent tasks in order.

### Parallel mode

1. **One workspace per task**, next to the repo and starting from the target bookmark (`../<repo>-<task>`, see `../jj-workflow/SKILL.md`; `git worktree add` without `.jj`). Never under `/tmp`: it is held in RAM.
2. **One implementer per workspace, one Verifier for all.** Only the Verifier runs suites and builds, through one lock:
   `flock ~/.cache/agents-heavy.lock timeout -k 30s <limit> agent-run <build or test cmd>`
   Implementers run at most one narrow check. Reviewers name the test they want instead of running it. Nobody repeats a check on unchanged code. Never hold the lock for a dev server; run at most one dev server and one browser in total.
3. **Merge each task when its review is clean**, with a separate merge subagent, onto a temporary local bookmark `afk-<date>` (see `../jj-workflow/SKILL.md`). Do not wait for the other tasks.
4. **Test the merged result once.** If it passes, move the target bookmark. If it fails, take out the task that broke it, retest the rest, and send the broken one to Phase 4.
5. **Clean up:** once the task's commits are in the target bookmark and its workspace has no other changes, run `jj workspace remove <task>`. If a task stopped or failed, keep its workspace and report the path.

## Progress updates

Whenever a task starts, changes stage, merges, or gets stuck, give one line per active or queued task without being asked:
`<task>: <queued | building | reviewing | verifying | merging | done | stuck>, <what is happening now>, <time in this stage>`

- Add how many heavy commands are waiting. Do not guess the time left.
- If a subagent stalls or is killed for memory, say what happened and what you are doing about it.

## Phase 0: Lock scope, queue & safety bounds

1. Record the base ref (`jj --no-pager log -r '@'` / target bookmark, or `git rev-parse HEAD`), task goal, acceptance checks, and explicit user overrides. Default is **commit locally only**; push only when explicitly instructed, and advance bookmarks only when instructed or in parallel mode.
2. **Handoff branch-sync guard:** Never merge, rebase, or port from external branches (`develop`, `main`, etc.) unless the current prompt asks for it, even if a handoff doc mentions it. If a sync looks required, stop and ask.
3. **Multi-task queue:** Persist an excluded `afk-todo.md` (`$(git rev-parse --git-path info/exclude)` or `../`) with each task's status, workspace and change ID. Read it again after compaction and never redo a merged task.
4. In `.jj` repos, record the starting op ID for rollback (see `../jj-workflow/SKILL.md`).
5. **Destructive-command guard:** Never force-push, run `rm -rf` outside scratch dirs, remove workspaces you did not create, drop non-isolated databases, or edit files outside task scope.

## Phase 1: Implement or merge (Implementer)

- Make the smallest change that fully solves the goal, reusing repo, standard-library, or installed code. No speculative refactors.
- Never weaken a test or reword an acceptance check to make it pass.
- For branch or bookmark merges, resolve conflicts cleanly while preserving intent (see `../jj-workflow/SKILL.md`).

## Phase 2: Diff-scoped review (fresh Reviewer)

Use one fresh reviewer; if you can choose its model, never a weaker one. Give it the goal, the diff against base (`jj --no-pager diff -f <base>` or `git diff <base>`) and any check results so far, but not the implementer's reasons.

- **Only problems this diff causes.** Open what it depends on (callers, schemas, config) to judge it. Log unrelated bugs; never fix them.
- **Two review axes:** (1) intent/spec compliance, and (2) correctness, edge cases, security, and tests. Use `adversarial-reviewer` for high-stakes changes.
- **Strict severity split:** **Blocking** (broken intent, bug, security/data-loss risk, missing required test, or a check loosened without a reason) or **Non-blocking** (style/nits). Every Blocking item requires `file:line` and concrete evidence. **Never block commits on nits**; drop them.

## Phase 3: Fresh verification (Verifier, serial under RAM cap)

- **Iron Law:** Run every check **after** the latest edit to the code it covers; never cite an older result.
- Run narrowest tests -> relevant suite, typecheck, and lint -> project-local verification skill or live repro when applicable.
- **No result is not a pass.** A check that timed out, came back empty, or ran zero tests is not done: rerun it once or report it. Read the exit status, not a cut-off tail.
- **RAM discipline:** In every mode, run heavy builds and suites one at a time through the Parallel mode lock.

## Phase 4: Bounded fix loop & circuit breaker

- Give **one** fresh Fixer the whole list, with `file:line` citations and failing output. Check the fix against that list and rerun the tests that cover it. Review the whole task diff again only if the fix went beyond the listed places.
- **Hard stop:** Max **4 rounds** or **2 consecutive identical failures**. On circuit-break or genuine ambiguity (missing secrets, irreversible product decision, broken external service), do **not** commit broken code: write a handoff doc per `../recall/SKILL.md` Mode 4a, then continue with tasks that do not depend on it, or stop.

## Phase 5: Pre-commit hygiene & commit

1. Inspect `jj --no-pager status` (or `git status`).
2. Exclude (`info/exclude`, then `jj file untrack`) or delete stray plans, temporary `afk-todo.md`, logs, and personal agent settings. Delete only files this run created.
3. Commit signed: `jj commit -m "<type(scope): subject>"` (`git commit` without `.jj`).

## Wake-up report

Start with anything asked for that is missing or different. Then: mode, what is still running or needs a decision, what was not tested or reviewed and why, change ID or handoff path, rounds, exact verification commands + pass counts, unrelated issues, bookmark/push status, workspaces kept, and **decisions made for the user**, one line each with the reason.
