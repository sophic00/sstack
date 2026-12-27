---
name: frontend-design
description: >-
  Distinctive visual design for new or redesigned web UIs (palette, typography,
  layout, anti-slop defaults, UI copy). Use when building or restyling frontend
  interfaces.
license: Complete terms in LICENSE.txt
---

# Frontend Design

Make deliberate, subject-specific visual choices so the UI never looks like a generic AI template. Where the user's brief pins down a visual direction, follow the brief first.

## Two-pass design process

1. **Plan first:** Draft a compact design token plan before writing UI code:
   - **Color:** 4–6 named hex values grounded in the subject matter.
   - **Type:** 1–2 distinct font families and clear size/weight hierarchy.
   - **Layout:** Alignment choice + short ASCII wireframe of the core viewport.
   - **Focus:** The single bold visual element that carries the identity.
2. **Critique before coding:** Check your plan against the generic AI defaults below. Replace anything that feels like a stock template, then build cleanly (watch CSS specificity so `.section` vs `.cta` selectors don't fight).

## Visual & layout rules

- **Avoid generic AI defaults (unless the brief asks for them):**
  - Warm cream (`#F4F1EA`) + serif display + terracotta (`#D97757`), or near-black + neon acid-green/vermilion.
  - Identical rounded SaaS card grids with soft `rgba(0,0,0,.1)` shadows and decorative gradient washes.
  - Template chrome: tracked ALL-CAPS eyebrow labels above every heading, `A · B · C` middot meta strings, `WORD — fragment` dashes, or `→` appended to every link/button.
  - Single italic/colored accent word inside headlines, gratuitous `01 / 02 / 03` numbering on non-sequential items, or fade-and-slide-up animations on every card.
- **Typography & layout:** Keep body line lengths `< 80ch` (slightly taller line-height for serifs). Use structural devices (borders, dividers, numbering) only when they encode real structure.
- **Restraint & quality floor:** Spend boldness in one place and keep everything else quiet. Ship responsive mobile-to-desktop layouts, visible keyboard focus, `prefers-reduced-motion` support, and accessible contrast without announcing it.
- **Motion:** Prefer user-triggered state feedback over decorative page-load loops; allow at most one orchestrated reveal when justified.
- **Visual QA:** Inspect live desktop and mobile screenshots before finishing and remove any leftover clutter.

## UI copy rules

- Write in the end user's vocabulary, not internal system terms ("Notifications", not "Webhook config").
- Use active voice and keep action names consistent across the flow (`Save changes` -> `Saved`, not `Submit`).
- Make empty states and errors direct and actionable in sentence case without apologizing or padding.
