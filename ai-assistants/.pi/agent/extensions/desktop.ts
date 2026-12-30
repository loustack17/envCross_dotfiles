import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import graphUpdate from "./graph-update.ts";
import safeProgramLookup from "./safe-program-lookup.ts";
import { guardSecrets } from "./secret-guard.ts";
import { reviewSecurity } from "./security-review.ts";
import sharedMemory from "./shared-memory.ts";
import watchPr from "./watch-pr.ts";

// Entry point for PI-Desktop: this folder is also a Desktop plugin (manifest.json). It runs the CLI
// extensions there and bridges what differs:
//   - Tool names are capitalised and Edit sends `ops`.
//   - tool_result handlers overwrite each other's result, so they run here as one chain, redaction last.
//   - A handler that fails or takes over 30 seconds is ignored, so nothing here waits for the user.
//   - Messages cannot be sent after a handler ends, so review findings travel with the next tool result.
// Desktop does not run extensions inside its own subagents; its approval prompts still apply there.
safeProgramLookup();

const reviewWait = 20_000;
const ownFolder = dirname(fileURLToPath(import.meta.url));
const launcher = join(homedir(), ".pi", "agent", "bin", "pi-launcher.js");
const cliNames: Record<string, string> = { Bash: "bash", Edit: "edit", Write: "write", Task: "subagent" };
type Handler = (event: any, ctx: ExtensionContext) => any;

export default function (pi: ExtensionAPI) {
  const results: Handler[] = [];
  const reports: string[] = [];
  let check: Promise<unknown> = Promise.resolve();
  const cli = new Proxy(pi, {
    get(target, key) {
      if (key !== "on") return Reflect.get(target, key, target);
      return (name: string, handler: Handler) => {
        if (name === "tool_result") results.push(handler);
        else target.on(name as any, name === "tool_call" ? (event: any, ctx: ExtensionContext) => handler(asCli(event), ctx) : handler);
      };
    },
  });

  sharedMemory(cli);
  graphUpdate(cli);
  watchPr(cli);
  reviewSecurity(cli, {
    pi: ["node", launcher],
    wholeSession: true,
    model: () => undefined, // Desktop's provider names differ; the CLI's default model reviews.
    deliver: report => { reports.push(report); },
    track: running => { check = Promise.all([check, running]); },
    notify: (ctx, message, level) => { try { ctx.ui.notify(message, level); } catch { /* The handler already ended. */ } },
  });
  results.push(async event => {
    if (event.toolName === "bash" || event.toolName === "subagent") {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([check, new Promise(done => { timer = setTimeout(done, reviewWait); })]);
      clearTimeout(timer);
    }
    const text = reports.splice(0).join("\n\n");
    return text ? { content: [...event.content, { type: "text", text }] } : undefined;
  });
  guardSecrets(cli, false);

  pi.on("tool_result", async (event: any, ctx) => {
    let current = asCli(event);
    const changes: Record<string, unknown> = {};
    for (const handler of results) {
      const change = await handler(current, ctx);
      if (!change) continue;
      Object.assign(changes, change);
      current = { ...current, ...change };
    }
    return Object.keys(changes).length ? changes : undefined;
  });
  pi.on("tool_call", (event: any, ctx) => {
    if (event.toolName !== "Edit" && event.toolName !== "Write") return;
    try {
      const { path } = asCli(event).input;
      if (typeof path === "string" && !isInside(ownFolder, resolve(ctx.cwd, path))) return;
    } catch { /* Block what cannot be checked. */ }
    return { block: true, reason: "These files are PI-Desktop's own safety checks. Ask the user to change them, or use the Pi CLI, which asks first." };
  });
  pi.on("before_agent_start", (event: any) => {
    const late = reports.splice(0).join("\n\n");
    const state = existsSync(launcher)
      ? "Commits are reviewed automatically in this session. Findings appear in a tool result; do not start your own security review of a commit unless one says so. After your last commit, run `git status` up to three times before you finish, until the review had time to report: each call waits for it."
      : "";
    return { systemPrompt: [event.systemPrompt, state, late].filter(Boolean).join("\n\n") };
  });
}

function asCli(event: any) {
  const { file_path, filepath, filePath, filename, fileName, file, ops, ...input } = event.input ?? {};
  const path = input.path ?? file_path ?? filepath ?? filePath ?? filename ?? fileName ?? file;
  return {
    ...event,
    toolName: cliNames[event.toolName] ?? event.toolName,
    content: event.content ?? [],
    input: { ...input, ...(path === undefined ? {} : { path }), ...(ops ? { edits: newTexts(ops).map(newText => ({ newText })) } : {}) },
  };
}

function newTexts(value: unknown, key = ""): string[] {
  if (typeof value === "string") return /^(old|find|path|op|type|kind|anchor)/i.test(key) ? [] : [value];
  return value && typeof value === "object" ? Object.entries(value).flatMap(([name, item]) => newTexts(item, Array.isArray(value) ? key : name)) : [];
}

function isInside(folder: string, target: string) {
  let existing = target;
  while (!existsSync(existing) && dirname(existing) !== existing) existing = dirname(existing);
  const path = relative(realpathSync.native(folder), join(realpathSync.native(existing), relative(existing, target)));
  return path === "" || !path.startsWith("..") && !isAbsolute(path);
}
