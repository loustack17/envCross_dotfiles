import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export default function (pi: ExtensionAPI) {
  const pending = new Set<string>();
  pi.on("tool_result", (event, ctx) => {
    if (event.isError) return;
    if ((event.toolName === "edit" || event.toolName === "write") && typeof event.input.path === "string") {
      pending.add(dirname(resolve(ctx.cwd, event.input.path)));
    } else if (event.toolName === "subagent") {
      // Delegates may have written; reconcile the parent checkout if a graph already exists.
      pending.add(ctx.cwd);
    }
  });
  pi.on("agent_end", async (_event, ctx) => {
    const dirs = [...pending];
    pending.clear();
    const roots = new Set<string>();
    for (const cwd of dirs) {
      try {
        const git = await pi.exec("git", ["rev-parse", "--show-toplevel"], { cwd, timeout: 3000 });
        if (git.code === 0 && git.stdout.trim()) roots.add(git.stdout.trim());
      } catch { /* Not a Git checkout, or Git is unavailable. */ }
    }
    for (const cwd of roots) {
      if (!existsSync(join(cwd, ".code-review-graph"))) continue;
      try {
        const result = await pi.exec("code-review-graph", ["update", "--skip-flows"], { cwd, timeout: 30000 });
        if (result.code !== 0 || result.killed) ctx.ui.notify("Code Review Graph update failed; graph may be stale.", "warning");
      } catch {
        ctx.ui.notify("Code Review Graph unavailable; graph may be stale.", "warning");
      }
    }
  });
}
