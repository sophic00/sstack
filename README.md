# vstack

Canonical, machine-agnostic agent stack shared across Antigravity, Claude Code, OpenCode, and Pi.

## Layout

- `GLOBAL.md` — portable global preferences (no host specs or secrets).
- `MACHINE.md` — untracked per-host overlay (written by `atelier` / chezmoi).
- `skills/`, `commands/`, `agents/` — single source of truth for all four harnesses.
- `tools/pi/` — Pi-only base instructions, `general` agent, prompts, and extensions.
- `bin/agents-link` — idempotent linker/compiler (Python 3 stdlib only, zero external deps).
- `bin/vstack-sync` — pulls `vstack` (`jj` if colocated, else `git --ff-only`) and runs `agents-link`.
- `deps.toml` — companion repos (`pi-subagents`, `pi-bg-run`, optional `telemetry`).
- `.rendered/` — generated combined `GLOBAL.md` (gitignored).

## Usage

```sh
~/.agents/bin/agents-link    # wire ~/.agents into Claude, OpenCode, Gemini/Antigravity, Pi
~/.agents/bin/vstack-sync    # pull updates and re-link
```

Heavy commands in skills invoke `agent-run <cmd>`, whose per-machine implementation lives in `~/.local/bin/agent-run` (managed by `atelier` / chezmoi).
