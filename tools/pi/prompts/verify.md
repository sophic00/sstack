---
description: Detect project toolchain, run tests/typecheck/lint, and report exact failures
argument-hint: "[target]"
---
Verify the project in the current working directory (target: ${@:-all relevant checks}):

1. Inspect project config files (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `Makefile`, etc.) to identify the actual test, typecheck, lint, and build commands — do not guess.
2. Run them (use `bg_run` for slow suites/builds, `bash` for quick checks).
3. Report a compact pass/fail table with exact failing commands, file/line references, and root causes. Do not edit files unless asked.
