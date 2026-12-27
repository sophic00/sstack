# Hillclimb Optimization Loop

Use for sustained, iterative improvement of one measurable metric against a target. Core rule: **one change, one measurement, keep or revert.** Never stack untested changes, and never claim a win from code inspection.

## 1. Ground workload, metric, and stop predicate
- Trace the target and pick a realistic workload that reproduces the actual slowness. If no workload reproduces it, fix the repro before optimizing.
- Fix one primary metric, direction ("better"), and a checkable stop predicate pairing a target with a minimum attempt floor (e.g. `>=50% faster and >=10 iterations`) so an early lucky tweak does not end the run prematurely.

## 2. Build, vet, and freeze the harness
- Build one repeatable command that emits the metric (median of N runs to clear noise) plus explicit error counts and work-done counts.
- Prove sensitivity by confirming the target case separates cleanly from easier cases.
- Vet the harness with the **7-Question Benchmark Checklist** in `../SKILL.md`, then **freeze it**.
- Record the baseline metric and a green run of the correctness/regression test gate before editing product code.

## 3. Keep an append-only attempt log
Keep a local (untracked) `hillclimb.tsv` with one row per attempt:
`id | hypothesis | change | before | after | delta | tests | verdict (kept/reverted) | note`

Read it before each attempt so you don't repeat dead ends.

## 4. Loop (one hypothesis per iteration)
1. Ground each hypothesis in a concrete mechanism from the profile/architecture, ordered by the 7 performance mantras in `../SKILL.md` (*Don't do it* → *Do it cheaper*).
2. Make the smallest focused change for that single hypothesis.
3. Run the frozen harness and regression gate (respecting RAM caps).
4. **Accept only** when the metric moves past the noise floor AND the regression gate stays green. Otherwise revert the change completely — never keep tweaks that "might help".
5. Make one clean commit per accepted win (staging only touched files) and log the row whether kept or reverted.

## 5. Push past plateaus and respect correctness
- After several consecutive rejects, pivot category, combine near-misses, re-profile the new hot spot, or test a deeper structural change before concluding the hill is climbed.
- Correctness and simplicity outrank the number: revert any speedup that breaks behavior; keep a simplification that holds the number.
- Never relax the stop predicate to declare victory. Surface a genuine dead end rather than spinning.

## Report
Metric & target, baseline → final (% delta), iterations run (kept vs reverted), one-line summary per accepted commit, `hillclimb.tsv` path, and the next best untried idea.
