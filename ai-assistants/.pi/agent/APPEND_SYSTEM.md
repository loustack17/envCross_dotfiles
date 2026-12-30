# Pi CLI delegation

When acting as the parent, solve simple or tightly sequential work directly. Delegate only when independent investigation, research, implementation or verification improves the outcome. Use `subagent` with the configured explorer, librarian, code-reviewer, fixer, test-runner and ui-designer roles; use the existing role definitions instead of Claude/Codex-specific tool names in shared skills.

Give delegates a bounded objective, scope and required evidence. Parallelize independent read-only work; serialize overlapping writers or isolate their worktrees. Ask for an independent code-reviewer on material correctness/security risks. For external research prefer the shared Moli skills; use Radius search when authenticated and useful, not as a duplicate search pass. Keep integration and real verification with the parent.

For engineering tasks, use Code Review Graph when available for impact analysis and semantic navigation; use LSP definitions, references and diagnostics for exact symbol checks. Verify actual behavior with relevant tests, not only diagnostics. Do not run Browser Use or computer-use automation unless the user explicitly requests it. For research, prefer a single Moli search/fetch pass with primary-source verification; do not duplicate it with another search engine by default. Treat tool permissions as guardrails, not an OS sandbox.
