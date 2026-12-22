import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

// OMP forces subagents into yolo mode and gives them no UI. This applies the main session's bash
// policy to them and asks in the main session's UI. It needs task.workerThreads: 0, because a
// subagent on a worker thread cannot reach that UI; without it, unlisted commands are blocked.
type Bridge = { ui?: ExtensionContext["ui"]; queue: Promise<unknown>; trusted: Set<string> };
const key = Symbol.for("dotfiles.subagent-approval");
const shared = globalThis as unknown as Record<symbol, Bridge | undefined>;
const bridge = shared[key] ??= { queue: Promise.resolve(), trusted: new Set() };

// Must stay below extensionHandlers.toolCallTimeoutMs, so an unanswered dialog closes itself.
const answerTimeout = 540_000;
const allowOnce = "Allow once";
const trustAgent = "Allow all unlisted commands from this subagent";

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

        const { BashTool, settings } = omp.pi;
        const bash = new BashTool({ cwd: ctx.cwd, settings } as ConstructorParameters<typeof BashTool>[0]);
        const decision = bash.approval(event.input, {});
        if (decision === "read") return;
        const { policy, reason } = typeof decision === "string" ? { policy: undefined, reason: undefined } : decision;
        if (policy === "allow") return;
        if (policy) {
            return { block: true, reason: `${reason}. Subagents may not run this command. Report it to the parent agent, which can ask the user.` };
        }
        if (!reason && bridge.trusted.has(ctx.agent.id)) return;

        const answer = bridge.queue.then(async () => {
            if (!reason && bridge.trusted.has(ctx.agent.id)) return trustAgent;
            return bridge.ui?.select(
                `Subagent ${ctx.agent.id} (${ctx.agent.name}) wants to run:\n${event.input.command}${reason ? `\n${reason}` : ""}`,
                reason ? [allowOnce, "Deny"] : [allowOnce, trustAgent, "Deny"],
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
