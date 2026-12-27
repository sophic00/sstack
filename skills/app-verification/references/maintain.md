# Maintain an App Verification Skill

A feature map rots the moment the app changes. This is the upkeep pass for a project-local verification skill (`.agents/skills/verify-*/` or `.claude/skills/verify-*/`). Cover every feature file from source and exercise every feature live.

## Outcomes (state exactly one)

- **clean:** every feature got source + live coverage; nothing worth changing.
- **changed:** proven doc, harness, or map corrections applied (re-read every edited file).
- **blocked:** coverage could not finish or a proven fix could not land safely — state the exact blocker.

## Edit scope

Edit **only** the verification skill's own directory (`SKILL.md`, `features/`, and its harness scripts). **Never edit product code** during a maintenance pass: a behavior the map expects that the app no longer performs is either doc drift (update the map) or a product regression (report it to the user — never paper over a real regression in docs).

## Pass

0. **Locate the target.** Find the project-local verification skill with Launch/Drive sections and a `features/` map. Multiple candidates → ask which one; none → switch to `create.md`.
1. **Index hygiene.** Read `features/README.md` and compare against sibling files. Fix missing, extra, duplicate, or dead links.
2. **Source wave.** Launch read-only subagents (one per feature file, or sequential if only 1–2 features) to inspect current source for each feature and return: feature summary / source entry points / likely doc drift with citations (or none) / one concise live verification recipe. Subagents never drive the app or edit files.
3. **Reconcile.** Merge overlapping recipes into as few app states as practical. Spot-check cited drift. Scan recent VCS churn (`jj log` / `git log`) for user-facing surfaces missing from the map (require a concrete source path before calling one missing).
3b. **Recent chat & regression harvest (when cited or relevant).** If the user references past chats, handoff docs, or newly hit regressions, mine workspace-scoped transcripts (using the paths in `../../recall/SKILL.md`) or cited handoff notes, confirm each failure mode against current source, and add targeted regression cases to `features/` so Step 4 verifies them live.
4. **Live pass (required even when source looks clean).** The coordinator drives the app serially following the skill's Launch model while holding three invariants:
   - **Health before driving:** run `doctor` before first drive, on each fresh CLI session, and after any failed drive. If a UI state wedges on a healthy process, reset to a known state or relaunch.
   - **Evidence survives cleanup:** verify captured proof artifacts remain at their named location after cleanup.
   - **No leaked residue:** clean up failed-iteration processes/state whether stuck, exited, or shared.
   - A `doctor` failure caused by skill drift is drift: fix it within edit scope and retry once before calling `blocked`. Mark unreachable features `verified-unreachable` only with the concrete unmet prerequisite and attempted route (and treat omitted prerequisites as doc drift). Re-drive any harness fix live before finishing.
5. **Triage:**
   - Wrong/missing user-POV description → **doc drift** (fix in map).
   - Working behavior the harness can't drive → **harness gap** (fix helper script, keep executable + documented, re-drive live).
   - App behavior actually broken → **product regression** (record clearly for the user; keep out of verification edits).
6. **Report.** State outcome (`clean` / `changed` / `blocked`), features covered, unreachable prerequisites, confirmed drift fixed, and any product regressions found. Keep scratch notes outside tracked files.
