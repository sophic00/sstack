---
name: blast-radius
description: >-
  Find what a change could break outside the diff and prove the key safety fact
  by running real code. Use for "blast radius", "what could this break?", or
  tricky diffs.
---

# Blast radius

Find what a change breaks somewhere else before it ships. Listing callers is not the job (grep does that in a second). The job is finding the breakage grep misses and **proving** whether the change is safe.

## Proof ladder (don't trust your own writeup)

A convincing-sounding writeup proves nothing. For each safety fact the change depends on, push it as far down this ladder as is cheap and state explicitly where you stopped:

1. **You said so.** Worthless on its own.
2. **You pointed at the line.** Exact `file:line`, or the dependency's actual source.
3. **You walked the failure path.** Showed step by step why the bad case cannot reach.
4. **You ran it.** A minimal script or test importing/calling the real code that fails loud if your assumption is wrong.
5. **You reproduced it in the running app.**

Step 4 is usually a small script importing the exact pinned library or function in question and exercising the edge case directly.

## Steps

1. **Read the full change, removed lines first.** Inspect the diff (`jj diff` / `git diff` / PR commits), every symbol added, modified, or removed, and implicit behavioral changes the diff doesn't spell out. For each check that was removed or loosened, say what it guaranteed and find what guarantees it now.
2. **Isolate the load-bearing safety fact.** Most risky-looking changes are safe (or unsafe) because of one or two core facts (e.g. *"this call only drops already-dead cache entries and never touches active ones"*). Spend your effort finding and testing that fact, not padding a long list of maybes.
3. **Look where grep stops.**
   - Read the actual source of pinned libraries you call (including local patches).
   - Trace execution timing: microtasks, async ordering, teardown/unmount/cleanup, lifecycle hooks.
   - Follow non-symbol couplings: wire/JSON formats, DB columns/migrations, cross-language byte formats, env/config keys, feature flags, and behavior 2–3 hops downstream.
   - Compare a new route, handler, or job with its siblings: a login check, limit, or validation they have and this one lacks is a risk. When a check errors or a setting is missing, access must be denied.
4. **Be honest about every risk.** Give concrete likelihood and impact, and say what undoing the code would **not** undo (lost data, private data exposed, money or messages sent). Separate confirmed risks from items you checked and cleared. Cite real `file:line` paths; never invent callers or APIs.
5. **Prove the core fact.** Run a script or targeted test against the real code and paste exact output.
6. **High-stakes diffs and designs: try to break them.** Give one `adversarial-reviewer` (more only for separate subsystems) the scope and the intent, not the author's reasons. Without subagents, run the same attack yourself. Heavy builds run one at a time. Rerun each reported command, drop what does not fail, and apply no fixes unless asked.

## Reply

Keep the reply direct, cite exact `file:line` and command output, with no filler or speculative padding:

- **What it does:** behavioral summary, including non-obvious effects.
- **Load-bearing safety fact:** state it, name which rung of the proof ladder you reached, and show the proof (or explicitly mark **unproven**).
- **Confirmed risks:** how it breaks, `file:line`, likelihood/impact, and repro/proof.
- **Cleared:** what you checked and why it is safe, including reviewer leads that did not hold.
- **Needs checking:** serious leads nobody could run here, with the missing step.
- **Before merging:** cheapest test or check that catches the real risk (including any script you ran).
