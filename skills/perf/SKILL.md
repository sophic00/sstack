---
name: perf
description: >-
  Benchmark, profile, and diagnose slowness, latency, or OOM issues (limiter,
  tuning, repeatability, hillclimb). Use for any benchmark, profiling, or
  speedup check.
---

# Perf

Tie every performance claim and fix to real measurements, never guesses from reading source.

- **Vetting a number / benchmark:** Run the **7-Question Checklist** below.
- **One-off perf fix:** Run **One-Off Perf Fix** (using the 7-Question Checklist on baseline and post-fix runs).
- **Sustained iterative optimization against a target:** Read `references/hillclimb.md`.

---

## 7-Question Benchmark Checklist

For a quick ballpark the user explicitly asked for, one run is enough (still check questions 4 and 7 and state it is one run). A choice between options is never a ballpark.

### Before running
- Write down the exact claim you expect to ship ("export is 30% faster at p50 on the 60k-row dataset").
- Read the measurement script: note what it times, counts, and ignores.
- Check machine load (`uptime`, `nproc`). If busy, interleave runs so both sides see the same noise and note it. Respect RAM limits (`agent-run <cmd>`).

### The 7 questions (answer from runs, not code inspection)
1. **Why not double? (Limiter)** Profile in a separate unmeasured run (`top`/`pidstat`, `node --cpu-prof`, `py-spy`, `perf`, `strace -c`, I/O wait) and map the hot spot to source. Watch the load generator too. If a change didn't move the number, find the limiter before calling it useless.
2. **Was it tuned?** Run every side like production: release builds, production flags, batching/transactions, pools, realistic warm/cold caches, identical versions and data. A limiter caused by an untuned default (debug build, per-row commit, missing index) means re-tune and re-measure before picking a winner.
3. **Did it break physical/Amdahl limits?** Check the math against disk/network bandwidth, core counts, and share of runtime. Removing 10% of runtime yields at most ~11% speedup. Beating a limit means you measured a cache, no-op, or bug.
4. **Did it error?** Count failures and non-success responses, and verify outputs are correct, not just present. Rejections are often fast; retries/timeouts are slow.
5. **Does it reproduce?** Run each side >=5 times alternating (`A, B, A, B...`) to cancel warmup and drift. Report median and range. A gap inside run-to-run variation is no measurable difference.
6. **Does it matter?** Pair any microbenchmark with the end-to-end user path at realistic size/concurrency, reporting the micro path's share of total time.
7. **Did it even happen?** Confirm work ran inside the timed region (request reached server, rows written, bytes read, result consumed — beware lazy generators, unawaited promises, or DCE'd results).

### Verdict format
- Lead with **faster**, **slower**, **no measurable difference**, or **inconclusive**.
- Always keep number + unit, run count, range, and profiled limiter together (e.g. `p50 41 ms -> 33 ms, median of 7 runs/side, range 32–35 ms, bound by JSON parsing on 1 core`).
- Call it **inconclusive** (and name the gap) if you cannot name the limiter, a side ran untuned, or questions 4 and 7 went unchecked.

---

## One-Off Perf Fix

1. Capture a baseline trace/measurement and vet it with the 7 questions above.
2. Ground hypotheses in the trace, trying the **performance mantras in order** (cheapest first — stop as soon as an earlier mantra hits target):
   1. **Don't do it.** Eliminate work whose result nothing uses.
   2. **Do it, but don't do it again.** Cache/memoize/deduplicate.
   3. **Do it less.** Batch, shrink payload, reduce frequency/allocations.
   4. **Do it later.** Defer/lazy-load off the critical path.
   5. **Do it when they're not looking.** Precompute or move to background/idle.
   6. **Do it concurrently.** Parallelize independent work.
   7. **Do it cheaper.** Faster algorithm, data structure, or lower-level code.
3. Apply one verifiable change at a time, capture a post-fix trace, vet the delta, and report baseline, post-fix, delta, limiter, and artifact paths.
