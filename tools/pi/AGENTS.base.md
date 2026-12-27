# Global Pi Instructions

## Exa MCP & Web Research

- Prefer **Exa MCP** for web search, technical docs, and static page reading:
  - Direct: `mcp__exa__web_search_exa`, `mcp__exa__web_fetch_exa`.
  - Deferred (use via `tool_search` or `codemode`): `web_search_advanced_exa`, `agent_run`, `agent_run_status`, `get_code_context_exa`, `company_research_exa`.
  - Use `codemode` with `Promise.allSettled` to batch multiple searches/fetches and filter large pages before returning them to context.
  - When `agent_run` returns `status: "running"`, poll `agent_run_status` with the same `runId` instead of starting a new run.

## Time-Sensitive Queries

- Pi does not inject `<current_date>`. Run `date` via `bash` before answering time-sensitive questions or constructing date-scoped searches.

## Dev Server Lifecycle (Visual QA)

- When running the UI visual QA loop from `GLOBAL.md` in Pi, launch the dev server with `bg_run` (`notify: "failure"`), inspect screenshots with `read`, and tear it down with `bg_job(action: "kill")`.

## Models & Verification

- Never hardcode providers or models in commands, scripts, or workflows. Default to the current session's active model (`$PI_PROVIDER/$PI_MODEL`); override only when explicitly requested.
- After implementing code changes, run the relevant tests, typechecks, or linters and report exact results (skip when I only asked to commit existing changes).
