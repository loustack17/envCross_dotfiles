import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

const engineeringTools = new Set([
    "ask", "bash", "edit", "glob", "grep", "lsp", "read", "task", "wait", "web_search", "write", "yield",
]);
const readOnlyHistory = /^(?:git (?:blame|diff|log|ls-files|merge-base|rev-parse|show|status)|jj diff|gh pr (?:diff|view))(?: [^;&|<>`$\n]*)?$/;
const writesOrRunsPrograms = /\s--(?:output|ext-diff|tool)\b/;

export default function (omp: ExtensionAPI) {
    let graphQueue = Promise.resolve();

    async function runGraph(ctx: ExtensionContext, args: string[], timeout: number) {
        try {
            const repo = await omp.exec("git", ["rev-parse", "--show-toplevel"], { cwd: ctx.cwd, timeout: 3000 });
            if (repo.code !== 0) return;

            const result = await omp.exec("code-review-graph", args, { cwd: ctx.cwd, timeout });
            if (result.code !== 0 && ctx.hasUI) {
                ctx.ui.notify(`Code Review Graph ${args[0]} failed (exit ${result.code}).`, "warning");
            }
        } catch (error) {
            if (ctx.hasUI) ctx.ui.notify(`Code Review Graph ${args[0]} failed: ${error}`, "warning");
        }
    }

    omp.on("session_start", async (_event, ctx) => {
        // Intersect with the session's grants; do not give a specialist new tools.
        await omp.setActiveTools(omp.getActiveTools().filter(name => engineeringTools.has(name) || name.startsWith("mcp_")));
        if (ctx.agent.kind === "main") await runGraph(ctx, ["status"], 10_000);
    });

    omp.on("tool_call", (event, ctx) => {
        if (ctx.agent.name !== "reviewer" || event.toolName !== "bash") return;
        const command = String(event.input.command).trim();
        if (readOnlyHistory.test(command) && !writesOrRunsPrograms.test(command)) return;
        return { block: true, reason: "reviewer is read-only: bash accepts one plain `git`, `jj diff`, or `gh pr diff|view` read, without pipes or redirection. Use read, grep, glob, or lsp for the rest." };
    });

    omp.on("tool_result", async (event, ctx) => {
        if (event.isError || (event.toolName !== "edit" && event.toolName !== "write")) return;

        graphQueue = graphQueue.then(() => runGraph(ctx, ["update", "--skip-flows"], 30_000));
        await graphQueue;
    });
}
