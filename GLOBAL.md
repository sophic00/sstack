# Global Preferences

## Machine & Resource Limits

- Run heavy builds, test suites, dev servers, and model checks via `agent-run <cmd>` when available; follow the host-specific limits in the `## Machine` section below (populated per host via `~/.agents/MACHINE.md`).

## Version control: jj, not git

- Repos with `.jj` use `jj` (Jujutsu) in colocated mode — never run mutating `git` commands there; fall back to `git` only without `.jj` or for read-only gaps. Check `jj status` before committing, keep GPG signing enabled, omit `Co-Authored-By:` AI trailers, and don't run review/tests when only asked to commit.
- Never commit personal local agent settings (`.claude/settings.local.json`, personal `.claude/`, `.pi/`, or `.gemini/` changes). Keep them out with `.git/info/exclude` (jj honors it in colocated repos), not `.gitignore`. If one is already tracked, `jj file untrack` it after excluding it.

## Output & Tooling

- Write documents, tables, and reports as local Markdown or HTML files in the working directory. Don't publish artifacts or cloud docs unless I ask.
- For anything slow or costly to generate (audio, video, big batch runs), show me the script or plan first and wait for approval.
- Explain in plain language, assume no prior background on internal systems, and keep initial explanations brief with a short diagram unless full depth is asked. When explaining a diff, skip test files unless asked.
- Use `agent-browser` only when JS rendering, interactive forms/auth, Electron apps, or screenshots are needed (this overrides any skill text preferring browser automation over web tools).
- When building or reshaping UI, verify visually before finishing when `agent-browser` is available: start the dev server, capture desktop and mobile screenshots, inspect the PNGs for layout, spacing, contrast, and overflow defects, fix them, and stop the dev server.

## Communication Shorthands

- **`simplify`**: Restate your last message in plain human language, short sentences, zero jargon, like one person talking to another.
- **`check`**: Restate in your own words what you think my goals are and what problem I'm trying to solve before acting.

## Workflow Triggers

- **AFK unattended loop (`/afk` / `@afk` / "going afk"):** When I write `/afk`, `@afk`, or ask to run unattended/AFK, read and follow `~/.agents/skills/afk/SKILL.md` before acting.
- **Lifecycle correction trigger (`lock this in` / `remember this`):** When I say `lock this in` or `remember this` after correcting a mistake or friction point, read and follow `~/.agents/skills/correct/SKILL.md` right away. Harden the repo at the highest level that works (architecture, types, lint/CI, behavior test, or rule table), or propose an approval-gated edit to a **project-local** skill (never edit global skills under `~/.agents/` or tool config dirs unless I explicitly ask).
- **Engineering principles:** Consult the `engineering-principles` skill for major architectural design or refactor decisions, or whenever I steer with a principle name (e.g. _prove it works_, _attack the premise_, _fix root causes_, _subtract before you add_, _boundary discipline_). Let domain skills (`debug`, `perf`, `correct`, `blast-radius`) handle their own workflows without double-loading.
