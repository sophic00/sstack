---
name: app-verification
description: >-
  Manual /app-verification only. Create or maintain a project-local
  verification skill (.agents/skills/verify-app/) that drives an app the way a
  real user does (web UI, CLI/TUI, desktop, API) with a maintained user-POV
  feature map and real runtime evidence.
disable-model-invocation: true
---

# App Verification

Build or maintain a project-local `verify-<app>` skill that proves real user-facing behavior end to end.

## Route the mode

1. Search the repository for an existing verification skill (typically `.agents/skills/verify-*/SKILL.md` or `.claude/skills/verify-*/SKILL.md` with Launch / Drive sections and a `features/` map).
2. **None exists (or user asked to create one):** Read `../skill-creator/SKILL.md` (since `skill-creator` is not auto-loaded), `references/create.md`, and `references/feature-map-example/`, then follow the creation flow end to end.
3. **One exists (and user asked to maintain/audit/update it):** Read `references/maintain.md` and run the upkeep pass. If multiple exist, ask which one to maintain.
