@./AGENTS.md

# Claude Code Specific

## Safety
- Never use `dangerouslyDisableSandbox` on shell tool calls.

## Agents
- Use explorer for repository exploration and symbol lookup instead of the built-in Explore agent, librarian for official documentation, verifier for change inventory and test or lint runs, oracle for architecture and independent review, fixer for scoped implementation, and designer for UI and accessibility work.
- Follow the shared omo-slim workflow for suitable material tasks. Keep orchestration and final acceptance in the main conversation.
- Before final acceptance of material changes, run verifier; pass its evidence to oracle when independent review adds confidence.
- Use oracle for independent review when useful. Do not assume a separate Codex session will review the work.

## Shell
- On Windows, use the native PowerShell tool for PowerShell commands.
- Launch the official CLI from the user's Fish terminal on Linux. Use Claude Code's supported native tools; do not force Fish into an unsupported interpreter setting or create shell adapters.
