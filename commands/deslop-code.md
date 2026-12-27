---
description: Strip AI-isms, redundant comments, and defensive bloat from the current code diff without changing behavior.
argument-hint: "[scope or branch]"
---

Inspect the code diff for the requested scope (default: uncommitted changes, or the current branch against main/master/develop if the working tree is clean; use `jj diff` in colocated `jj` repos, `git diff` otherwise) and remove code slop without changing intended behavior:

- Delete comments that restate what the code already says; keep only non-obvious "why" comments.
- Remove unnecessary defensive checks, dead fallback branches, unused abstractions, and redundant type casts that cannot trigger in this codebase.
- Simplify over-engineered helpers and verbose error-wrapping chains to match surrounding idioms.
- After editing, run the project's tests, typecheck, and lint (capped with `agent-run` for heavy suites) to verify behavior is unchanged, and summarize what was removed in a few lines.
