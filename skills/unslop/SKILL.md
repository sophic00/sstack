---
name: unslop
description: >-
  Manual /unslop only. Remove AI writing tells, filler, hedging, and bloated
  phrasing from docs, PRs, RFCs, READMEs, or emails.
disable-model-invocation: true
---

# Unslop

Edit text to remove AI patterns. Scan for the patterns below, then rewrite. Preserve meaning and match the intended tone.

## Word choice

- Use the plain word: "use", not "utilize" or "leverage"; "is" or "has", not "serves as", "stands as", "boasts", or "features".
- No AI vocabulary: additionally, crucial, delve, enhance, foster, landscape, pivotal, showcase, testament, underscore, vibrant.
- No abstract metaphor nouns: substrate, wedge, vector, nexus, primitive, harness, surface, scaffolding, paradigm, ratchet, north star, flywheel. Use the concrete word.
- No metaphor, aphorism, personified code, or figurative verb where a literal phrase exists.
- One name per thing. Repeat it instead of rotating synonyms.
- Cut adverbs or use a stronger verb. Give the number instead of vague intensifiers.

## Tone and filler

- No praise or agreement openers. Respond directly.
- No chatbot phrases ("I hope this helps!", "Let me know if...").
- No vague attributions ("experts believe"). Name the source or delete.
- No generic conclusions. State specific plans or facts.
- Cut filler: "in order to" becomes "to"; delete "it is important to note that".
- Cut gratuitous prose hedging (default to at most "may"), **except** preserve calibrated confidence hedges when reporting findings or historical rationale (e.g. "likely", "record does not say", "inferred from...").

## Structure

- One idea per sentence. Split any sentence the reader has to reread.
- Active voice. Name the actor unless it is unknown or irrelevant.
- Say what it does, not how it feels. Name the mechanism or the number. Cut any sentence that could appear unchanged in another project's docs.
- Write whole sentences with their articles and verbs. Spell out arrows and abbreviations in prose.
- No trailing "-ing" phrases that add no fact ("highlighting...", "ensuring...").
- No "not just X, but Y". State the point directly.
- No "from X to Y" unless X and Y sit on a real scale.
- Don't force ideas into threes.

## Punctuation and formatting

- No em dashes, en dashes, or hyphens used as dashes, and do not swap parentheses in as stand-ins for dashes. Use a period or a comma.
- A colon goes before a list or an example, never mid-sentence as a connector.
- Sentence case headings. Straight quotes. No decorative emojis.
- Don't bold every proper noun or acronym.
- No bold label and colon that restates its line ("**Performance:** Performance improved..."). A bold lead-in that ends in a period and adds new detail is fine.
