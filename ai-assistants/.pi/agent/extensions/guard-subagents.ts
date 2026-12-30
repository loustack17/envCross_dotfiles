import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { rejectProjectRules } from "./subagent/child-guard.ts";

// Load pi-guard in every subagent. Its questions appear in this session through the shared UI,
// which subagent/child-guard.ts reads. Based on "Keep a guard in every child" in pi-subagents.
const agentDir = join(homedir(), ".pi", "agent");
const childGuard = join(agentDir, "extensions", "subagent", "child-guard.ts");
const subagentsPackage = join(agentDir, "npm", "node_modules", "pi-subagents", "package.json");
const parentUi = Symbol.for("envcross.subagent-approval-ui");
const harmlessTools = new Set(["subagent_agents", "subagent_status", "subagent_wait", "subagent_stop"]);

export default function (pi: ExtensionAPI) {
  rejectProjectRules(pi);
  let registration: { dispose(): void } | undefined;
  let failure: string | undefined = "Subagents are disabled until pi-guard is added to them.";

  pi.on("session_start", async (_event, ctx: ExtensionContext) => {
    (globalThis as any)[parentUi] = ctx.hasUI ? ctx.ui : undefined;
    try {
      const api = createRequire(subagentsPackage).resolve("pi-subagents/required-child-extensions");
      const { registerRequiredChildExtensions } = await import(api);
      registration?.dispose();
      registration = registerRequiredChildExtensions({
        sessionId: ctx.sessionManager.getSessionId(),
        extensions: [{ id: "pi-guard", path: childGuard }],
        requireForAllRunners: true,
      });
      failure = undefined;
    } catch (error) {
      failure = `Subagents are disabled because pi-guard could not be added to them: ${(error as Error).message}`;
      throw error;
    }
  });
  pi.on("tool_call", event => failure && event.toolName.startsWith("subagent") && !harmlessTools.has(event.toolName)
    ? { block: true, reason: failure } : undefined);
  pi.on("session_shutdown", () => {
    registration?.dispose();
    delete (globalThis as any)[parentUi];
  });
}
