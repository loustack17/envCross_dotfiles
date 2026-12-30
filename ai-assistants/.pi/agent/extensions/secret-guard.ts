import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { namedSecretFile, privatePath } from "./lib/secret-files.ts";
import { collectSecrets, redact, removed } from "./lib/secret-values.ts";

// Keeps secret values away from the model. pi-guard covers secret files in the file tools, but it allows
// cat, grep and similar commands on every file. This adds two layers:
//   1. A call that names a secret file or folder needs approval, or is blocked where nobody can be asked.
//   2. Known secret values are removed from every tool result, however they were read.
// These are guardrails. A program the agent runs can still send a secret over the network; only a
// container, WSL or keeping secrets out of the project prevents that.

// These commands only report names, so they may mention a secret file.
const namesOnly = /^[ \t]*(ls|test|\[|stat|git[ \t]+(check-ignore|status|ls-files|rm[ \t]+--cached))[ \t][^|&;<>`$()\r\n]*$/;

interface ToolInput { command?: unknown; path?: unknown; content?: string; edits?: { newText?: string }[] }

/** With askUser off, a call that names a secret file is always blocked. */
export function guardSecrets(pi: ExtensionAPI, askUser = true) {
  pi.on("tool_call", async (event, ctx) => {
    try {
      const input = event.input as ToolInput;
      return destroysHiddenValue(input, ctx.cwd) ?? await approveSecretFile(event.toolName, input, ctx, askUser);
    } catch (error) {
      return { block: true, reason: `The secret file check failed: ${(error as Error).message}` };
    }
  });
  pi.on("tool_result", (event, ctx) => {
    try {
      const secrets = collectSecrets(ctx.cwd);
      const before = [event.content, event.details];
      const [content, details] = redact(before, secrets);
      if (JSON.stringify([content, details]) !== JSON.stringify(before)) return { content, details } as any;
    } catch (error) {
      return { content: [{ type: "text" as const, text: `Output withheld: secrets could not be removed (${(error as Error).message}).` }], details: undefined, isError: true };
    }
  });
}

function destroysHiddenValue({ path, content, edits = [] }: ToolInput, cwd: string) {
  const writesMarker = [content, ...edits.map(edit => edit.newText)].some(text => text?.includes(removed));
  if (!writesMarker || fileContains(resolve(cwd, String(path)), removed)) return;
  return { block: true, reason: `The new text contains "${removed}", which stands for a value hidden from you. Writing it would destroy the real value. Edit only the other lines.` };
}

async function approveSecretFile(tool: string, { command, path }: ToolInput, ctx: ExtensionContext, askUser: boolean) {
  const searches = tool === "grep" || tool === "find";
  const named = typeof command === "string" && !namesOnly.test(command) && namedSecretFile(command);
  const file = named || (typeof path === "string" || searches) && privatePath(ctx.cwd, String(path ?? "."), searches);
  if (!file) return;
  const allowed = askUser && ctx.hasUI
    && await ctx.ui.confirm("Use of a secret file", `${file} in:\n${command ?? path}\n\nThe agent may see its contents.`);
  if (!allowed) return { block: true, reason: `This names the secret file ${file}. Work from .env.example or ask the user; do not try another way to read it.` };
}

function fileContains(path: string, text: string) {
  try { return readFileSync(path, "utf8").includes(text); } catch { return false; }
}

export default function (pi: ExtensionAPI) {
  guardSecrets(pi);
}
