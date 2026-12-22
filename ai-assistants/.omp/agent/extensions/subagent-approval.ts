import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { YAML } from "bun";

// OMP runs subagents in yolo mode without a UI. This applies the bash.patterns in config.yml to them
// and asks in the main session's UI. It uses only the public extension API; OMP's own prompt rules
// still apply afterwards. It needs task.workerThreads: 0, because a subagent on a worker thread
// cannot reach that UI; without it, unlisted commands are blocked.
type Bridge = { ui?: ExtensionContext["ui"]; queue: Promise<unknown>; trusted: Set<string> };
type Rule = { match: string; approval: string };
const key = Symbol.for("dotfiles.subagent-approval");
const shared = globalThis as unknown as Record<symbol, Bridge | undefined>;
const bridge = shared[key] ??= { queue: Promise.resolve(), trusted: new Set() };

const configFile = join(homedir(), ".omp/agent/config.yml");
// Must stay below extensionHandlers.toolCallTimeoutMs, so an unanswered dialog closes itself.
const answerTimeout = 540_000;
const allowOnce = "Allow once";
const trustAgent = "Allow all unlisted commands from this subagent";
// Anything the shell could expand, chain, or redirect is never treated as an allowed command.
const plainCommand = /^[\w ./:=@,+%'"-]+$/;

function matches(rule: Rule, command: string) {
    const pattern = rule.match.split("*").map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${pattern}$`, "s").test(command.trim().replace(/\s+/g, " "));
}

function classify(command: string) {
    const { bash } = YAML.parse(readFileSync(configFile, "utf8")) as { bash: { patterns: Rule[] } };
    const restricted = bash.patterns.filter(rule => rule.approval !== "allow");
    const allowed = bash.patterns.filter(rule => rule.approval === "allow");

    const parts = command.split(/&&|\|\||[;|&\n]/);
    const rule = restricted.find(candidate => [command, ...parts].some(part => matches(candidate, part)));
    if (rule) return { blockedBy: rule.match };

    const steps = command.split(" && ");
    return { allowed: steps.every(step => plainCommand.test(step.trim()) && allowed.some(candidate => matches(candidate, step))) };
}

export default function (omp: ExtensionAPI) {
    omp.on("session_start", (_event, ctx) => {
        if (ctx.agent.kind !== "main") return;
        bridge.ui = ctx.hasUI ? ctx.ui : undefined;
        bridge.trusted.clear();
    });

    omp.on("session_shutdown", (_event, ctx) => {
        if (ctx.agent.kind === "main") bridge.ui = undefined;
    });

    omp.on("tool_call", async (event, ctx) => {
        if (ctx.agent.kind !== "sub" || event.toolName !== "bash") return;

        const command = String(event.input.command);
        const { blockedBy, allowed } = classify(command);
        if (blockedBy) {
            return { block: true, reason: `Subagents may not run commands that match \`${blockedBy}\`. Report it to the parent agent, which can ask the user.` };
        }
        if (allowed || bridge.trusted.has(ctx.agent.id)) return;

        const answer = bridge.queue.then(async () => {
            if (bridge.trusted.has(ctx.agent.id)) return trustAgent;
            return bridge.ui?.select(
                `Subagent ${ctx.agent.id} (${ctx.agent.name}) wants to run:\n${command}`,
                [allowOnce, trustAgent, "Deny"],
                { signal: AbortSignal.timeout(answerTimeout) },
            );
        });
        bridge.queue = answer.catch(() => {});

        const choice = await answer;
        if (choice === trustAgent) bridge.trusted.add(ctx.agent.id);
        if (choice === allowOnce || choice === trustAgent) return;
        return { block: true, reason: "The user did not approve this command. Use a listed command, or report what you need to the parent agent." };
    });
}
