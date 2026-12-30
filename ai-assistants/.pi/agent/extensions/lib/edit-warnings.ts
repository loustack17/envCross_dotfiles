import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { run } from "./run.ts";

const plugin = "security-guidance@claude-plugins-official";
export type Notify = (ctx: ExtensionContext, message: string, level: "info" | "warning") => void;

/** Adds the local pattern warnings of Claude Code's security-guidance plugin to edits. */
export function warnOnEdits(pi: ExtensionAPI, notify: Notify) {
  const hook = findPatternHook();
  if (!hook) {
    pi.on("session_start", (_event, ctx) => notify(ctx, `Security warnings on edits are off: the Claude plugin ${plugin} was not found. Commits are still reviewed.`, "warning"));
    return;
  }
  pi.on("tool_result", async (event, ctx) => {
    if (event.isError || event.toolName !== "edit" && event.toolName !== "write") return;
    const { path, content, edits = [] } = event.input as { path: string; content?: string; edits?: { newText: string }[] };
    const [tool, input] = event.toolName === "write"
      ? ["Write", { file_path: path, content }] as const
      : ["Edit", { file_path: path, new_string: edits.map(edit => edit.newText).join("\n") }] as const;
    try {
      const warning = await patternWarning(hook, ctx.sessionManager.getSessionId(), ctx.cwd, tool, input);
      if (warning) return { content: [...event.content, { type: "text" as const, text: warning }] };
    } catch (error) {
      notify(ctx, `Security check of the edit failed: ${error}`, "warning");
    }
  });
}

function findPatternHook() {
  try {
    const installed = JSON.parse(readFileSync(join(homedir(), ".claude", "plugins", "installed_plugins.json"), "utf8"));
    const hook = join(installed.plugins[plugin][0].installPath, "hooks", "security_reminder_hook.py");
    return existsSync(hook) ? hook : undefined;
  } catch {
    return undefined;
  }
}

async function patternWarning(hook: string, sessionId: string, cwd: string, toolName: string, input: Record<string, unknown>) {
  const { code, stdout, stderr } = await run("python", [hook], cwd, JSON.stringify({
    session_id: sessionId, cwd, hook_event_name: "PostToolUse", tool_name: toolName, tool_input: input,
  }), 30_000, { ...process.env, ENABLE_CODE_SECURITY_REVIEW: "0", ENABLE_STOP_REVIEW: "0", SECURITY_GUIDANCE_PORTABLE_OUTPUT: "1" });
  if (code === 2) return stderr;
  if (code !== 0) throw new Error(stderr.slice(-300));
  return stdout ? JSON.parse(stdout).hookSpecificOutput?.additionalContext ?? "" : "";
}
