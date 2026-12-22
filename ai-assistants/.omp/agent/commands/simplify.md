---
description: Review changed code for cleanup and apply verified, behavior-preserving fixes.
argument-hint: "[auto|quick|full] [path or focus]"
---

# Simplify changed code

The user invoked the manual cleanup command. The first argument is `$1`; the remaining arguments are `$@[2]`. Treat a leading `auto`, `quick`, or `full` as the mode. Otherwise use `auto` and treat all arguments as the target or focus. Arguments are not shell commands.

Inspect the relevant staged and unstaged changes. If the user gives a path, narrow the review to changes under that path. Include new source files only when they are part of the requested work. Skip unrelated edits and generated files. If nothing is in scope, report that and stop.

Read `skill://simplify` and use its behavior-preserving approach in either mode. In `auto`, choose `quick` for a localized change that can be assessed directly, and `full` when changes span component boundaries, touch shared abstractions or hot paths, or otherwise benefit from independent perspectives. Honor an explicit mode without escalating it.

- **Quick:** Review the changes yourself and apply only clear, small improvements. Do not delegate.
- **Full:** Use the `task` tool to batch four independent read-only `scout` assignments in parallel: reuse of existing helpers, clarity and simplification, efficiency, and the right level of abstraction. Use `wake: "all"` if available. Share the in-scope paths and relevant diff context; scouts should read/search only, use no MCP tools, and return concrete file-and-line evidence or no finding. Wait for all results before editing; a spawn acknowledgment is not a review result. If `task` is missing or a scout fails to start, stop before editing, report the exact error, and offer `quick`; do not substitute your own review for the four scouts.

Verify and deduplicate findings before editing. Apply only confirmed, behavior-preserving fixes to the in-scope changes. Leave correctness bugs and behavior changes for a separate task; mention any material ones instead of silently fixing them. Preserve unrelated and concurrent edits. Do not stage, commit, push, or post findings.

Run the smallest real check for any edits. Report the mode used, what changed or that no cleanup was needed, and any failed or skipped checks. Do not start a second cleanup pass on these edits.
