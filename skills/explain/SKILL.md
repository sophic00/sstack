---
name: explain
description: >-
  Explain code, plans, or architecture in plain words with small diagrams. Use
  for "explain", "what is X", "how X works", "how we will implement", or
  tradeoffs; not tutor.
---

# Explain

Explain what a system is, how it works, and why it is shaped that way without flooding the user with prose or jargon. Read-only: do not edit code.

## Pick the shape

- **Subsystem / change / plan walkthrough (default):** Trace code, implementation plans, and VCS/PR history, then teach plainly with progressive diagrams.
- **Placement / ownership / tradeoff question:** Trace relevant modules and return a tight cited brief with a compact tradeoffs table and clear recommendation.

## Gather ground truth first

1. **Trace the code ("how"):** Delegate broad unfamiliar subsystems to a read-only subagent so raw reads stay out of main context; inspect small targets directly. Cite real paths and symbols.
2. **Check the record ("why"):** Inspect commits and PR/issue discussions (`jj log`, `git log`, `gh pr view/list`) when rationale or thresholds matter. Cite what authors wrote, mark inferences explicitly as inferences, and state what the record leaves unanswered.

## Explain concisely with diagrams

- **Opening pass cap & depth calibration:** Hold initial orientation explanations to **<= 120 words of prose** plus **1 focused diagram** (<= 6–8 nodes with short human labels), then stop and offer 2–3 concrete follow-up threads. Let the user pull detail on follow-up; never dump walls of text. When the user explicitly asks how a mechanism works underneath (algorithm, parser, detection, storage internals), trace the actual data structures and code path rather than summarizing high-level workflow steps.
- **Diagram format by surface:** In terminal CLIs where raw ` ```mermaid ` blocks do not render visually, default to **compact ASCII/Unicode box diagrams** (`<= 15` lines). Use `mermaid` only in GUIs, artifacts, or Markdown files that render it. When the user wants a local HTML visual explainer, schema view, or rich multi-part diagram, read and follow `../visual-explainer/SKILL.md`.
- **Anchor abstractions in real data:** When explaining a layer, storage unit, or internal concept (e.g. a batch, commit, or session), show one tiny concrete example of the actual stored fields or bytes rather than only abstract boxes.
- **Progressive diagrams:** For 3+ moving parts, build up in 2–3 small diagrams (flow, state, ownership, sequence) rather than one dense chart. When spatial layout/coordinates matter and image generation is available, sketch a clean labeled whiteboard diagram.
- **Plain human language:**
  - Short sentences, active voice, everyday words ("use", not "utilize"; no AI buzzwords, metaphor nouns like "substrate"/"nexus", filler openers, or em dashes).
  - Name the thing and the problem it solves, tie it to this codebase (`in X, we use this to...`), and define any unavoidable technical term in plain words on first use.
  - Skip what the user already knows. No quizzes, pacing theater ("Pause here", "here's where it gets interesting"), or stock labels ("TL;DR", "At its core", "The key insight").

## Reply

Deliver the explanation directly (never a meta-report about files read): core mechanism + diagram, any `why` findings with confidence preserved, and 1–3 concrete follow-up threads.
