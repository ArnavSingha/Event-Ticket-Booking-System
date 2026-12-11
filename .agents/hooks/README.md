# Workspace Hooks (`.agents/hooks.json`)

- **`SessionStart`** (`./hooks/session-start.ps1`): Injects `AGENTS.md` invariants at session startup.
- **`PreToolUse`** (`./hooks/safety-guard.ps1`, matcher `run_command`):
  - **Deny**: Blocks unauthorized `git commit`, `git push`, `git reset --hard`, `DROP DATABASE`, and broad `rm -rf`.
  - **Allow**: Auto-allows simple local read/check commands (`npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `git status`, `git diff`) when running sandboxed.
  - **Ask**: Prompts for sensitive operations (Docker, Prisma migrations, package installs, `BypassSandbox`, or chained shell commands).
  - *Security Note*: Regex checks in `safety-guard.ps1` are workflow convenience guardrails only, not a security boundary; Antigravity sandbox and OS permissions enforce actual isolation.
- **`PostToolUse`** (`./hooks/post-edit-check.ps1`, matcher `write_file|edit_file`):
  - Checks modified files for `.env` writes, `debugger` statements, and `console.log(` in `backend/src/`, recording structured audit entries to `.agents/hooks/edit-audit.log`.
