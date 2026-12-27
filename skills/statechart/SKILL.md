---
name: statechart
description: >-
  Manual /statechart only. Check a TLA+ model with TLC or a Lean 4 proof and
  render Mermaid/SVG state graphs, shortest bug paths, and proof trees.
disable-model-invocation: true
---

# Statechart

Draw how a TLA+ system moves between states or how a Lean 4 proof works, in the operator's words.

## Run

`scripts/statechart` runs `scripts/statechart.ts` with Node 22.18+, Bun 1.1.5+, or Deno 2.0+. The first positional argument selects TLA+ or Lean 4 mode, and `--out DIR` must be new or empty in both modes. Always point `--out` at a scratch directory outside the repo so charts stay out of your checkout.

```sh
# TLA+ model (cap RAM with agent-run so large models do not OOM)
agent-run <skill dir>/scripts/statechart SPEC.tla [--config FILE] [--view FILE] [--out DIR]

# Lean 4 theorem (pinned to Lean v4.34.1)
<skill dir>/scripts/statechart FILE.lean THEOREM [--view FILE] [--tactics] [--out DIR]
```

## Load the matching mode guide

- **TLA+ models:** Read `references/tla.md` before writing specs, `--view` modules, or interpreting `report.md` and bug paths.
- **Lean 4 proofs:** Read `references/lean4.md` before running against a `.lean` file or writing a Lean `--view` module.
- **Rendering SVG images:** Read `references/render.md` (Pele renderer) when the operator asks for an image or a chart is too large to read as Mermaid text. Do not use another renderer unless asked.

## Hand off

Give the operator each chart as a `mermaid` code block (plus Pele SVGs if rendered), the exact command to regenerate into a new `--out` folder, and the mode-specific findings (TLA+ bug paths + code replay + hidden steps; or Lean 4 verdict + unproven paths + hidden lemmas).
