---
name: skill-creator
description: >-
  Manual /skill-creator only. Create or refine skills, author personal -mode
  skills from session history, validate skill frontmatter, and run qualitative
  or quantitative skill evals.
disable-model-invocation: true
---

# Skill Creator

Build lean, portable Agent Skills that change agent decisions without bloating context.

## Route the task

- **Personal `-mode` skill from session history (e.g. `vaibhav-mode`):** Read `references/automate-me.md` and follow that workflow.
- **New or existing task skill:** Follow the drafting, validation, and optional eval loop below.

## 1. Capture intent and design

Extract as much as possible from the current conversation first, then ask only for missing details:
1. What concrete outcome or workflow should the skill enforce?
2. Should it auto-trigger on user intent, or run manually only (`disable-model-invocation: true`)?
3. What inputs, tools, or output shape does it expect?
4. Does it need objective test cases (file transforms, scripts, fixed workflows) or quick qualitative review (writing style, subjective judgment)?

## 2. Structure with progressive disclosure

```text
<skill-name>/
├── SKILL.md            # YAML frontmatter + core workflow (<200 lines preferred, <500 max)
├── scripts/            # Deterministic helper scripts (executed without loading into context)
├── references/         # Mode-specific docs loaded only when needed
└── assets/             # Templates or static output files
```

### Frontmatter rules
- `name`: lowercase kebab-case matching the directory name (max 64 chars).
- `description`: primary trigger surface (max 1024 chars, target 150–400 chars). State **what** it does and **when** to use it in user-intent terms, plus near-miss exclusions when adjacent skills exist.
- `disable-model-invocation: true`: use ONLY for explicit manual slash workflows. When set, the model never sees the description, so do not list natural-language triggers in `description`.

### Ruthless cut pass (before finishing any draft)
- Delete any line that does not change an agent's decision.
- Explain *why* only when a rule would be misapplied without rationale; avoid all-caps `MUST`/`NEVER` bloat.
- Delegate to sibling skills by relative path (`../unslop/SKILL.md`) instead of restating them.
- Point at structural sources (types, lints, scripts) instead of duplicating them in prose.
- Check that every relative path resolves and run `python3 <skill-creator-dir>/scripts/quick_validate.py <path/to/skill>`.

## 3. Eval and iterate (when requested or objectively testable)

Store eval prompts in `evals/evals.json` (see `references/schemas.md`) and run outputs in sibling `<skill-name>-workspace/iteration-<N>/eval-<name>/<side>/run-<N>/`.

1. **Run with-skill vs baseline:** Run the task without the skill first; if it already succeeds, stop. Then launch isolated subagents for each prompt in `with_skill/` and `without_skill/` (or `old_skill/` from a snapshot when editing an existing skill), 3 runs per side for a quick check, 5 or more before claiming a number, alternating. Cap heavy builds/tests with `agent-run` and limit concurrency to match this host's `## Machine` limits. If subagents are unavailable, run sequentially inline.
2. **Draft assertions:** Write objectively verifiable expectations (`text`, `passed`, `evidence`) and save to `eval_metadata.json` / `evals/evals.json`. Skip artificial assertions for subjective skills.
3. **Grade & aggregate:**
   - Grade each run following `agents/grader.md` into `grading.json` (use scripts for deterministic checks).
   - Aggregate from the `skill-creator` directory:
     ```bash
     python3 -m scripts.aggregate_benchmark <workspace>/iteration-N --skill-name <name>
     ```
   - Review anomalies following `agents/analyzer.md` (and `agents/comparator.md` for optional blind A/B judging).
4. **Human review:** Generate the review UI (use `--static <out.html>` in headless sessions):
   ```bash
   python3 <skill-creator-dir>/eval-viewer/generate_review.py <workspace>/iteration-N \
     --skill-name "<name>" --benchmark <workspace>/iteration-N/benchmark.json \
     --static /tmp/<name>-review.html
   xdg-open /tmp/<name>-review.html   # or share the path
   ```
5. **Refine from feedback:** Generalize fixes (avoid overfitting to test examples), extract repeated ad-hoc scripts into `scripts/`, cut unproductive instructions spotted in transcripts, and rerun into `iteration-<N+1>/`.

## 4. Tune trigger description

1. Draft ~20 realistic queries (half should-trigger across phrasings, half tricky near-miss should-not-trigger).
2. Optionally review them with the user via `assets/eval_review.html` (fill `__EVAL_DATA_PLACEHOLDER__`, `__SKILL_NAME_PLACEHOLDER__`, `__SKILL_DESCRIPTION_PLACEHOLDER__`, write `/tmp/eval_review_<name>.html`, and open with `xdg-open`).
3. Split into train and held-out sets; refine `description` so it covers all should-trigger intents, excludes near-misses, stays distinctive among sibling skills, and stays concise (<1024 chars).
4. Re-run `python3 <skill-creator-dir>/scripts/quick_validate.py <path/to/skill>` and show the before/after diff.

## 5. Package (optional)

```bash
python3 -m scripts.package_skill <path/to/skill>
```
