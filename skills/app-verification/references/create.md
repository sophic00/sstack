# Create an App Verification Skill

Every serious project needs a scripted way to drive the real app and prove behavior: launch it, exercise a feature the way a user would, and capture evidence. Generate this as a project-local skill (`.agents/skills/verify-<app>/`) written for a cold-start agent mid-task that has never seen the app.

## 1. Interview the repo, not the user

Answer these from the codebase and ask the user only what you cannot observe:

- **Surface:** what does a user actually touch? Web UI, CLI/TUI, desktop app, API, mobile app, library? Pick the primary one and note the rest.
- **Run:** how does the app start locally? Prefer the repo's own documented dev command (`package.json`, `Makefile`, README). Note ports, env vars, seed data, auth.
- **Drive:** how can an agent interact with it programmatically? Prefer existing harnesses first (Playwright/Cypress, expect scripts, PTY helpers, curl endpoints, debug port), then generic recipes (`agent-browser`/CDP for web & Electron, tmux/PTY for CLI/TUI, plain HTTP for services).
- **Observe:** what evidence can be captured? Screenshots, ARIA snapshots, terminal transcripts, response bodies, logs, exit codes, DB state.
- **Isolate:** can two instances run side by side (ports, disposable data dirs, profiles)? If not, state that explicitly: refusing to double-drive a shared instance beats corrupting the user's session.

If the checkout doesn't build or start as-is, fix or report that precisely before generating; a skill written against a broken base teaches wrong steps. If an irrelevant missing asset blocks startup (static dir, sample config), the generated skill may create it as clearly marked verification scaffolding and remove it in cleanup.

## 2. Generate the skill

Read `../../skill-creator/SKILL.md` first (not auto-loaded) for frontmatter, progressive-disclosure, and cut-pass rules, and validate the generated skill with `python3 ~/.agents/skills/skill-creator/scripts/quick_validate.py .agents/skills/verify-<app>`.

Write `.agents/skills/verify-<app>/SKILL.md` with YAML frontmatter (`name: verify-<app>` and a clear `description` naming the app, surface, and trigger) and these sections grounded in what the repo actually has (no placeholders left):

- **Launch:** exact start command and readiness check (log line, prompt, usable state from an empty data dir including migrations/seeding — not just an open port while init scripts still run). Include teardown. For a short-lived CLI/TUI, launch means build once, then run each drive in an isolated PTY or tmux session.
- **Doctor:** one read-only check answering "is this instance worth driving?" (process up, right build/version, port owned by us, auth valid). Agents run this first whenever anything looks off.
- **Drive:** concrete harness recipes with real selectors/commands from this repo. Prefer stable handles (ARIA roles/names, data attributes, prompt strings, route paths) over coordinates or tab order.
- **Evidence:** what to capture and where it goes. Proof standards:
  - Exercise real user paths, not internal setters or test-only endpoints.
  - Capture the action and resulting state, not just the final screen, plus side effects (files written, DB rows, messages sent).
  - Mocks only where a production boundary already isolates the external system; verify what any dry-run or test mode actually skips by observing side effects.
  - **Visual parity (for UI migrations/rewrites):** freeze baseline screenshots across component states *before* editing; never modify the baseline or weaken the harness to make a diff pass; verify pixel-exact equivalence via automated image diff rather than eyeballing.
- **Cleanup:** tear down only instances this run started (never `pkill` by broad process name). Remove scratch state, **never** remove proof artifacts — evidence must survive cleanup at its named location.
- **Helpers:** every shipped script is executable and its exact invocation is shown in `SKILL.md`.

## 3. Seed the feature map

Create `.agents/skills/verify-<app>/features/README.md` plus one file per user-facing feature (aim for top 3–5 to start from routes, commands, menus, or docs), following `feature-map-example/`. Each feature file uses four H2s in order:
1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with <harness>` (starts with `Preconditions:` + labeled action/command/observable-result bullets)
4. `Gotchas`

If seed data lacks a precondition a journey needs, fail the journey and document the reason in `Gotchas`. Never weaken a journey to make it pass.

## 4. Prove the generated skill before handoff

Run its instructions end to end once: launch, doctor, drive ONE mapped feature, capture evidence, clean up, and confirm proof artifacts still exist after cleanup. Fix anything that fails, cleaning up failed iterations so no stray processes/ports leak. A generated skill that was never executed is a draft, not a deliverable. If proven in a stand-in environment, list every setup step the stand-in provided that the real target won't.

## 5. Hand off

Summarize the generated skill path, harness, mapped features, proof evidence location, and note that `/app-verification` (maintain mode) keeps the map honest as the app evolves.
