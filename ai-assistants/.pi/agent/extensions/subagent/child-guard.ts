import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { guardSecrets } from "../secret-guard.ts";

// Runs inside subagents only; guard-subagents.ts registers it. A background subagent runs in another
// process, finds no shared UI, and so has every command that needs approval blocked.
const guardPath = join(homedir(), ".pi", "agent", "npm", "node_modules", "pi-guard", "src", "index.ts");
const parentUi = Symbol.for("envcross.subagent-approval-ui");
const queueKey = Symbol.for("envcross.subagent-approval-queue");
const shared = globalThis as any;

// Parallel subagents ask one at a time.
function inTurn<T>(ask: () => Promise<T>): Promise<T> {
  const result = (shared[queueKey] ?? Promise.resolve()).then(ask);
  shared[queueKey] = result.catch(() => {});
  return result;
}

function askInParent(ctx: ExtensionContext, name: string): ExtensionContext {
  const ui = shared[parentUi] as ExtensionContext["ui"] | undefined;
  if (ctx.hasUI || !ui) return ctx;
  const childUi = {
    confirm: (title: string, message: string, options?: any) => inTurn(() => ui.confirm(`${name}: ${title}`, message, options)),
    custom: (factory: any, options?: any) => inTurn(() => ui.custom((tui: any, theme: any, keys: any, done: any) => {
      const dialog = factory(tui, theme, keys, done);
      return {
        render: (width: number) => [theme.fg("warning", `Subagent: ${name}`.slice(0, width)), ...dialog.render(width)],
        handleInput: (data: string) => dialog.handleInput?.(data),
        invalidate: () => dialog.invalidate?.(),
      };
    }, options)),
  };
  return new Proxy(ctx, {
    get: (target, key) => key === "hasUI" ? true : key === "ui" ? childUi : Reflect.get(target, key, target),
  });
}

// Session names look like "subagent-fixer-<uuid>-1".
function agentName(sessionName = "unnamed"): string {
  return sessionName.replace(/^subagent-/, "").replace(/-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}.*$/, "");
}

/**
 * pi-guard applies rules from the opened project without asking, so a cloned repository could switch
 * approvals off. It reads them once at startup; block every tool for as long as they are in effect.
 */
export function rejectProjectRules(pi: ExtensionAPI) {
  const file = join(process.cwd(), ".pi", "settings.json");
  let hasRules = false;
  try {
    hasRules = Object.hasOwn(JSON.parse(readFileSync(file, "utf8")), "guard");
  } catch {
    // A missing or unreadable file gives pi-guard no project rules.
  }
  if (!hasRules) return;
  const reason = `Tools are disabled: ${file} changes the approval rules. Ask the user to review and remove its "guard" section, then restart Pi.`;
  pi.on("session_start", (_event, ctx) => ctx.ui.notify(reason, "error"));
  pi.on("tool_call", () => ({ block: true, reason }));
}

export default async function (pi: ExtensionAPI) {
  rejectProjectRules(pi);
  const { default: guard } = await import(guardPath);
  const asksInParent = new Proxy(pi, {
    get(target, key) {
      if (key !== "on") return Reflect.get(target, key, target);
      return (event: any, handler: any) => target.on(event, event !== "tool_call" ? handler
        : (call: any, ctx: ExtensionContext) => handler(call, askInParent(ctx, agentName(pi.getSessionName()))));
    },
  });
  guard(asksInParent);
  guardSecrets(asksInParent);
}
