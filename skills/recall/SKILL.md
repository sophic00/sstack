---
name: recall
description: >-
  Create/read handoff docs, catch up in chat, recall prior sessions, pick up a
  branch, or pause safely. Use for "handoff doc", "catch me up", "resume", or
  /recall.
---

# Recall

Pick the mode matching the request and stay strictly in scope. Use plain human voice (short sentences, no jargon or filler).

---

## Mode 1: In-chat catch-up ("catch me up" / ketchup)

Summarize what changed in **this chat** since the user's last message and list every call waiting on them. Keep this turn read-only.

- Open with one short sentence stating what waits on the user (or that nothing does).
- Keep "what happened" under ~100 words (excluding visuals); omit SHAs, commands, and paths unless needed to act.
- Show visuals first when helpful (screenshots or small Mermaid diagrams <=6 boxes, <=8 words/box — never draw a status list).
- Summarize each user request in one spoken-style bullet (outcome + state: done, running, failed, unchecked); omit no-op work.
- List every **action item** only the user can take (approvals, choices, irreversible actions, missing access) with: call, recommendation, link/PR/branch, impact, evidence, risk, and option tradeoffs. Never invent calls.

---

## Mode 2: Cross-session context recall ("recall my work on X" / "where did I leave off")

Rebuild working context across recent sessions and VCS/PR state before acting:

1. **Lock scope:** Pin time window (default: 7 days), topic, and workspace (current workspace only unless asked). State the scope back.
2. **Mine workspace-scoped transcripts:** Order by mtime, grep the topic first, and read only matching sections (use subagents for large scans):
   - **Claude Code:** `~/.claude/projects/<slug>/*.jsonl`
   - **Pi:** `~/.pi/agent/sessions/` (matching workspace)
   - **Antigravity (CLI & GUI):** `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl` and `~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl`
   - **OpenCode:** `~/.local/share/opencode/opencode.db` (read-only SQLite: `session_v2`, `session_message`, `session_part`)
3. **Sweep shared record & live state:** Check `jj log` / `git log`, `gh pr list`, `gh issue list`, and live `jj status` / `git status`. Never trust stale transcripts over current repo/PR state.
4. **Output contract:**
   - **Capsule:** <=5 bullets on overall state.
   - **Threads:** 1 line each prefixed with `[merged #N]`, `[open PR #N]`, `[in flight <branch>]`, `[verified, uncommitted]`, `[reverted #N]`, or `[planned, not started]`.
   - **Problems:** <=5 recurring issues, reverted fixes, or open failures.
   - **Next move:** single concrete next action.

---

## Mode 3: Session / branch pickup ("take over this branch" / resume prior work)

1. Read the prior trail (transcript, resume note, or `jj log`/`git log` + diff against base) end/metadata first, scanning back for decisions.
2. Diff **done vs pending** and name the exact resume point without redoing completed work.
3. Verify inherited completion claims against real artifacts before calling anything shipped.
4. Reply with: where prior work stopped, inherited vs redone, resume point, and next action.

---

## Mode 4: Handoff doc & Safe pause

### 4a. Handoff doc ("create a handoff doc" / "handoff")

Write a self-contained markdown handoff doc for the next session without forcing a `wip:` commit:

1. Write to the requested path, or `../<topic>-handoff-<YYYY-MM-DD>.md` outside a `jj` repo (if inside a repo, append to `$(git rev-parse --git-path info/exclude)` before writing so `jj` does not snapshot it).
2. Include: goal, verified state (done vs pending with exact paths and commands), open edge cases/decisions, exact repro inputs/commands, rollback/reversal steps (whenever system, infra, or config changes were made), and a copy-paste next-session starter prompt.

### 4b. Pause safely ("pause safely" — explicit only)

1. Finish or cleanly revert the current atomic step; stop background subagents.
2. Take **no irreversible actions** (no new PR; no push unless already pushing that branch).
3. Save work durably as a clear `wip:` commit (noting if tree is broken).
4. Write a concise resume note to `~/.cache/agent-resume/<slug>-resume.md` (not `/tmp/`, which wipes on reboot) with: intent, verified progress, tree state, exact next step, key files, and gotchas.
5. Reply with: pause point, disk/resume note path, commit status, and first action on resume.
