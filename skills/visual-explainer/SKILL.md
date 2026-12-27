---
name: visual-explainer
description: >-
  Self-contained local HTML explainers and mockups (architecture flows, DB
  schemas, UI prototypes, diff/plan audits) with inline SVG. Use when asked for
  an HTML doc.
---

# Visual Explainer

Generate a clean, offline, single-file local `.html` page that explains a system, schema, diff, or UI concept visually without walls of text.

## Output & repo hygiene

- Write a **single self-contained `.html` file** (inline CSS, inline SVG, inline JS; zero required CDN requests so it works offline over `file://`).
- Write to the user's requested path, or `../<topic>-explainer.html` outside a `jj` repo (if inside a repo, append to `$(git rev-parse --git-path info/exclude)` before writing so `jj` does not snapshot it). Never publish artifacts unless asked.

## Pick the matching mode

- **Architecture / Execution Flow:** Short hero takeaway (<=3 sentences) + interactive inline SVG diagram (pan/zoom or click-to-inspect node details) + numbered execution steps citing real `file:symbol:line` paths + collapsible concrete data samples ("what is actually stored on disk or in memory").
- **DB Schema & Sample Data Explorer:** Inline SVG entity-relationship diagram + searchable/filterable table cards showing columns, keys, plain-English "why it exists / when populated", and 2–3 representative sample rows per table.
- **UI Mockup / Concept Preview:** Interactive clickable HTML prototype written strictly in **end-user product vocabulary** (zero internal review notes, TODO tags, or implementation meta commentary inside UI chrome).
- **Diff / Plan Visual Audit:** Side-by-side before/after comparison or structured decision matrix with status badges and expandable details.

## Design & anti-slop rules

Compose with `../frontend-design/SKILL.md`:

- **Deliberate palette & theme support:** Pick 4–6 subject-matched CSS token colors with a working **Light/Dark toggle** (honoring `prefers-color-scheme` and `prefers-reduced-motion`). No generic purple gradients, stock SaaS card grids, or decorative emojis.
- **Prefer inline SVG over external Mermaid scripts:** Hand-crafted inline SVG guarantees crisp rendering offline, clean typography, and exact box sizing. Use Mermaid only if explicitly asked, configuring `theme: 'base'` mapped to page CSS tokens and verifying rendered bounds.
- **Card & copy restraint:** Keep node/card labels short (<=2 brief sentences). Move deep payloads, SQL queries, and code snippets into click drawers or `<details>` blocks.

## Visual QA before handoff (when `agent-browser` is available)

1. Open the `file://` URL in `agent-browser` and confirm zero JS console errors.
2. Capture desktop (`1440x900`) and mobile (`390x844`) screenshots, then inspect both PNGs with `read_file` for overlapping SVG text, clipped labels, poor contrast, or horizontal overflow.
3. Fix any layout or contrast defect, re-verify, and close the browser.
4. Reply concisely with the clickable `file://` path and a 3–5 bullet guide to what the page covers.
