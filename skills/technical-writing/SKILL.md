---
name: technical-writing
description: >-
  Technical writing standard (Diátaxis, clear procedural English, concise PR
  briefings). Use when writing or reviewing docs, RFCs, READMEs, PR
  descriptions, or commits.
---

# Technical writing

Write so a tired engineer understands on the first read.

## Pick one mode first (Diátaxis)

One document, one mode — split and link instead of mixing:
- **Tutorial (learning by doing):** State what the learner builds; every step yields a visible result; keep explanation to one clause + link.
- **How-to (steps to a goal):** Assume competence. Direct actions only, allow forks, title by task.
- **Reference (lookup facts):** Dry, complete, sure; mirror the structure of the thing described.
- **Explanation (understanding why):** One bounded topic covering tradeoffs, history, constraints, and alternatives (the only mode where opinion belongs).
- **Local HTML explainer, diagram, or UI mockup:** Read and follow `../visual-explainer/SKILL.md` first instead of writing prose-heavy HTML.

## Clarity & style rules

- **Plain, direct English:** Use everyday words ("use", not "utilize"; "is/has", not "serves as"/"boasts"). Cut AI filler (`crucial`, `delve`, `enhance`, `landscape`, `pivotal`, `showcase`, `underscore`) and abstract metaphors (`substrate`, `nexus`, `harness`, `flywheel`).
- **One idea per sentence:** Keep procedural steps under ~20 words and reference sentences under ~25 words; vary length in explanations for rhythm. Be concrete ("a column rename fails the build", not "schema changes cause issues").
- **Active voice & direct commands:** Address the reader as "you" in present tense; put the condition or warning before the step; put the common case first. Never use "please", "simply", "easy", or "quickly" in procedures.
- **Unambiguous syntax:** Keep "only" and "not" beside the word they modify. Give every pronoun (`it`, `this`, `they`) one clear noun antecedent (never refer to a whole clause). Keep articles (`a`, `the`), repeat articles in series when needed, and skip idioms, Latin abbreviations, and `etc.`.
- **Consistent real names:** Use real symbol, file, flag, and command names in code font, UI elements in **bold**, and one name per concept everywhere.
- **Define codebase nouns on first use:** Explain internal or domain-specific terms (e.g. `detector`, `accessor`) in plain English with one concrete example the first time they appear.
- **Revise in place:** When fixing unclear or misleading prose, rewrite the offending sentence directly — never append a side clarification or caveat defending the old wording.
- **Punctuation & structure:** Use periods instead of semicolons, em/en dashes, slashes, or `(s)`. Headings in sentence case (one h1, no skipped levels); numbered lists for sequences, bullets otherwise; introduce lists with a complete sentence.

## PR descriptions, commits, and repo checks

- **PR descriptions (<40 lines):** Conventional title `type(scope): subject` (naming a real carrying symbol) plus only the non-empty `##` headings in order: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs`, `## Blast Radius`, `## Verification`. Link logs, SHA lists, and large tables instead of pasting inline.
- Product UI copy follows product copy guidelines, not doc style.
- Match repo indentation in snippets, use real paths, and verify every count/tree claim against the commit (include the regenerating command).
