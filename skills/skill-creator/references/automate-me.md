# Personal `-mode` Skill Authoring (Automate-Me)

Use this workflow when the user asks to capture their recurring working conventions into a personal `-mode` skill (e.g. `vaibhav-mode`) or refresh an existing one from recent transcripts.

Do **not** use this for a narrow task-specific skill — use the standard `skill-creator` loop directly.

## 1. Check for an existing mode skill

Search `.agents/skills/*-mode/SKILL.md` (project) and `~/.agents/skills/*-mode/SKILL.md` (global — read-only unless the user explicitly asks to edit their personal global mode). If one exists, confirm whether to **update in place** (default: mine only history since last edit, revise contradicted rules, add genuinely new ones) or start fresh.

## 2. Mine workspace-scoped history

Locate transcripts for the **active workspace only** (never glob across unrelated projects) using the canonical harness paths in `../../recall/SKILL.md` (Mode 2).

Split recent history (2–4 weeks) across parallel read-only subagents (or scan directly if only a few chats exist). Hunt for signals seen across **2+ distinct sessions** (drop lone one-offs):
- Response preferences (length, visuals/diagrams, tone, formatting corrections)
- Delegation & subagent habits
- Verification posture (what counts as "done", tests vs live repro)
- Code & prose discipline (style, lints, principles cited)
- Process conventions (`jj`/git, commits, PRs, reviews)

## 3. Structured interview

Mining misses unexpressed preferences. Ask 1–2 concise multiple-choice questions (4–6 options, multi-select where helpful) starting broad ("Which areas matter most?") then narrowing, followed by one free-form catch-all. Never dump 20 questions.

## 4. Draft, prune, and keep operational

- Group findings only into sections where the user has a **specific, non-default rule** (skip empty sections; don't force symmetry).
- **Skill prose discipline:** When in doubt, delete. Keep only prose that changes a decision. Tell the agent what to do and skip the rationale unless the rule is confusing without one. Reference other skills by path instead of inlining them. Point at structural sources (types, lints, config) over prose.
- Set `disable-model-invocation: true` by default unless the user wants the mode always-on.
- Run `../../unslop/SKILL.md` over every line, show the draft, and cut ruthlessly. A mode skill is subjective output — iterate by vibe-checking with the user rather than heavy quantitative benchmarks.
