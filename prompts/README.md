# AI Session History (`prompts/`)

This directory preserves the complete, unedited AI conversation history associated with the **StagePass — Event Ticket Booking System** repository.

## Included Sessions

| File | AI Tool | Scope & Notes |
|---|---|---|
| [antigravity-main-session.md](antigravity-main-session.md) | **Antigravity** (Google Deepmind IDE Agent) | Complete verbatim export of every `USER_INPUT` prompt (including pasted requirements, ChatGPT audit texts, and instructions) and every assistant `PLANNER_RESPONSE` + tool call summary in chronological order. |
| [antigravity-audit-finalization-session.md](antigravity-audit-finalization-session.md) | **Antigravity** (Google Deepmind IDE Agent) | Complete verbatim export of the final readiness audit, frontend TDD polish, and submission-prep session. |
| [antigravity-subagent-architecture-reviewer.md](antigravity-subagent-architecture-reviewer.md) | **Antigravity Subagent** | Complete Architecture Reviewer subagent transcript. |
| [antigravity-subagent-security-db-reviewer.md](antigravity-subagent-security-db-reviewer.md) | **Antigravity Subagent** | Complete Security & DB Reviewer subagent transcript. |
| [antigravity-subagent-test-quality-auditor.md](antigravity-subagent-test-quality-auditor.md) | **Antigravity Subagent** | Complete Test Quality Auditor subagent transcript. |
| [antigravity-subagent-implementation-reviewer.md](antigravity-subagent-implementation-reviewer.md) | **Antigravity Subagent** | Complete Implementation Reviewer subagent transcript. |
| [antigravity-subagent-browser-qa-verifier-1.md](antigravity-subagent-browser-qa-verifier-1.md) | **Antigravity Subagent** | Complete Browser QA Verifier 1 transcript. |
| [antigravity-subagent-browser-qa-verifier-2.md](antigravity-subagent-browser-qa-verifier-2.md) | **Antigravity Subagent** | Complete Browser QA Verifier 2 transcript. |
| [antigravity-subagent-browser-qa-verifier-3.md](antigravity-subagent-browser-qa-verifier-3.md) | **Antigravity Subagent** | Complete Browser QA Verifier 3 transcript. |
| [chatgpt-session-status.md](chatgpt-session-status.md) | **ChatGPT** | Honest availability record regarding the external ChatGPT web session. |

## Redaction & Integrity Policy

- No messages were summarized, paraphrased, or rewritten.
- Local OS profile paths (`C:\Users\...`) were replaced with `<USER_HOME>` / `<WORKSPACE_ROOT>`, and local `.env` secrets / database connection strings were scrubbed (`[REDACTED_SECRET]` / `[REDACTED_PASSWORD]`).
- Missing external ChatGPT web transcripts are explicitly reported as unavailable rather than fabricated.
