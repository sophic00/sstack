---
description: Structured Exa research brief with parallel codemode fetch and explicit gaps
argument-hint: "<topic>"
---
Research the following topic thoroughly and return a crisp, source-backed brief:

Topic: ${@:-none}

1. If the topic is time-sensitive, run `date` first.
2. Use Exa MCP tools (`web_search_exa`, `web_fetch_exa`, and deferred `web_search_advanced_exa` / `agent_run` + `agent_run_status` when multi-step cross-checking helps). Batch independent searches and full-page fetches in `codemode` (`Promise.allSettled`) to filter noise.
3. Read primary sources in full rather than relying on snippets; escalate to `agent-browser` only if a key source requires JS rendering or interaction.
4. Structure the output as: **Key Findings**, **Evidence & Trade-offs** (with inline source URLs/dates), and **Open Gaps / Uncertainties**.
