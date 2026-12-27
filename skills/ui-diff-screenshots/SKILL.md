---
name: ui-diff-screenshots
description: >-
  Manual /ui-diff-screenshots only. Capture annotated before/after UI diff
  screenshots across desktop and mobile, prove zero missed changes via pixel
  + accessibility + DOM diffs, and generate REVIEW.html and INDEX.md.
disable-model-invocation: true
---

# UI Diff Screenshots

Capture annotated before/after screenshots for every visible UI change in a diff across desktop and mobile, prove coverage against the base revision, and emit `REVIEW.html` + `INDEX.md`.

## 1. Scope & classify the diff

1. Inspect the non-test frontend diff (`jj --no-pager diff -f <base> --stat` or `git diff <base>...HEAD --stat`).
2. Classify every change:
   - **visible:** copy, badge/chip, enabled/disabled state, layout, style, new or removed block
   - **invisible:** comments, refactors, internal types, unused helpers
   - **data-dependent:** renders only under specific DB/scan/error states
3. Trace each visible change to its rendered route/trigger, including knock-on consumers (e.g. removing a feature gate).

## 2. Output outside the repo

Write output to `<parent-dir>/ui-diff-ss/<slug>-<YYYY-MM-DD>/` (outside any `jj` working copy so screenshots never auto-snapshot; or exclude in `info/exclude` first).

## 3. Boot isolated Head & Base stacks

- Never disturb active dev servers or checkout branches inside the main working tree.
- Prefer a project-local isolated stack script if the repo provides one; otherwise start Head on a free port under `agent-run`.
- Create an isolated Base checkout with `scripts/base_worktree.sh up <repo> <base-rev> <base-dir>` (supports both `.jj` and `.git`) and serve Base on a second port against the same seeded data.
- Seed realistic data so changed states render (empty pages hide diffs).

## 4. Capture & annotate (desktop + mobile)

1. Drive UI via `agent-browser` (load `agent-browser skills get core` if needed; reuse auth with `--state` / `--session`) or project Playwright.
2. Capture **Desktop (`1440x900`)** and **Mobile (`390x844`)** (plus `set media dark` when theme/CSS changed):
   - Save `before/<id>.png` + `before/<id>.snap.txt` (Base) and `after/<id>.png` + `after/<id>.snap.txt` (Head).
3. Collect element bounding boxes (`agent-browser --json get box <sel>` or Playwright `boundingBox()`) for semantic labels, or let `scripts/annotate.py --baseline` auto-cluster pixel diffs.
4. Annotate with `scripts/annotate.py`:
   ```bash
   python3 <skill-dir>/scripts/annotate.py \
     --image after/<id>.png --baseline before/<id>.png \
     --boxes boxes/<id>.json --out annotated/<id>.png \
     --side-by-side sbs/<id>.png --heatmap heat/<id>.png
   ```
   Colors: `changed` (`#E11D48`), `added` (`#16A34A`), `removed` (`#D97706`).
5. **Visual QA:** Open **every** annotated PNG with `read_file`. Fix boxes hugging a sub-control (box the row), truncated tall tables (increase viewport height for that shot), or obscured labels.

## 5. Triple-proof coverage audit

Run all three checks so no change slips through:
1. **Visual pixel diff:** `scripts/annotate.py --baseline` (`diff_pct > 0`) catches CSS, spacing, icon, and color shifts.
2. **Accessibility snapshot diff:** `agent-browser diff snapshot --baseline before/<id>.snap.txt` catches `aria-*`, `disabled`, role, and interactive-state changes.
3. **Structured dump diff:** `python3 <skill-dir>/scripts/diff_dumps.py before.json after.json`. Every changed state needs a screenshot; drop any `SAME` screenshot (mark data-dependent if needed); fix every `STEP FAILED`.

## 6. Build review board & clean up

1. Write `<out>/manifest.json` and run:
   ```bash
   python3 <skill-dir>/scripts/build_review.py <out>/manifest.json
   ```
   Emits `<out>/INDEX.md` and self-contained `<out>/REVIEW.html` (interactive before/after slider, filters, heatmap, lightbox).
2. Stop only the servers you started, verify ports are free and main repo `jj status`/`git status` is clean, and give the user the `REVIEW.html` + `INDEX.md` paths plus `scripts/base_worktree.sh down <repo> <base-dir>` cleanup command.
