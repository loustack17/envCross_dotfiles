import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { getAgentDir, parseFrontmatter, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const tools = {
    Read: ["read"], Glob: ["find", "ls"], Grep: ["grep"], Bash: ["bash"],
    Edit: ["edit"], Write: ["write"], BrowserPreview: [],
} as const;
const maxParallel = 4;
const maxTaskChars = 6000;
const maxReportChars = 12000;
const timeoutMs = 10 * 60_000;
const thinkingLevels = new Set(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);

type Agent = {
    name: string;
    description: string;
    prompt: string;
    model?: string;
    thinking?: string;
    tools: string[];
    browserUnavailable: boolean;
};

function roster(): Map<string, Agent> {
    const result = new Map<string, Agent>();
    const dir = join(getAgentDir(), "agents");
    if (!existsSync(dir)) return result;
    for (const name of readdirSync(dir).sort()) {
        if (!/^[a-z0-9][a-z0-9-]{0,39}\.md$/.test(name)) continue;
        const { frontmatter: h, body } = parseFrontmatter<Record<string, unknown>>(readFileSync(join(dir, name), "utf8"));
        if (h.name !== name.slice(0, -3) || typeof h.description !== "string" || !h.description.trim()) {
            throw new Error("Invalid agent identity: " + name);
        }
        if (!body.trim() || body.length > 8000 || !Array.isArray(h.tools) || !h.tools.length) {
            throw new Error("Invalid agent prompt or tool list: " + name);
        }
        const rawTools = h.tools;
        if (!rawTools.every((t) => typeof t === "string" && Object.hasOwn(tools, t))) {
            throw new Error("Unrecognized agent tool: " + name);
        }
        const granted = [...new Set(rawTools.flatMap((t) => [...tools[t as keyof typeof tools]]))];
        if (!granted.length) throw new Error("Empty CLI tool grant: " + name);
        if (h.model !== undefined && (typeof h.model !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(h.model))) {
            throw new Error("Use a configured provider/model pin or omit model: " + name);
        }
        const thinking = typeof h.thinkingLevel === "string" && thinkingLevels.has(h.thinkingLevel)
            ? h.thinkingLevel : undefined;
        result.set(name.slice(0, -3), {
            name: name.slice(0, -3), description: h.description, prompt: body.trim(),
            model: typeof h.model === "string" ? h.model : undefined, thinking,
            tools: granted, browserUnavailable: rawTools.includes("BrowserPreview"),
        });
    }
    return result;
}

// Invoke the same CLI entrypoint, not a shell command or a PATH-selected wrapper.
function cliInvocation(args: string[]): { command: string; args: string[] } {
    const script = process.argv[1];
    if (/^(node|bun)(\.exe)?$/i.test(basename(process.execPath))) {
        if (!script || !existsSync(script)) throw new Error("Cannot resolve the current Pi CLI entrypoint.");
        return { command: process.execPath, args: [script, ...args] };
    }
    return { command: process.execPath, args };
}

function bounded(text: string): string {
    return text.length > maxReportChars
        ? text.slice(0, maxReportChars) + "\n[Report truncated; request focused evidence if needed.]"
        : text;
}

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };
type Outcome = { agent: string; ok: boolean; report: string; usage: Usage };

async function executeAgent(agent: Agent, task: string, cwd: string, parentModel: string, parentThinking: string | undefined, signal?: AbortSignal): Promise<Outcome> {
    const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    const fail = (report: string): Outcome => ({ agent: agent.name, ok: false, report: bounded(report), usage });
    if (signal?.aborted) return fail("Cancelled before launch.");

    const prompt = agent.prompt + "\n\nYou are a bounded Pi CLI delegate. Do not delegate. No commit, push or external mutation. Output concise evidence."
        + (agent.browserUnavailable ? "\nBrowserPreview is a desktop-only tool; report unavailable visual checks." : "");
    const argv = ["--mode", "json", "-p", "--no-session", "--no-extensions", "--no-mcp",
        "--no-skills", "--no-prompt-templates", "--no-themes", "--tools", agent.tools.join(","),
        "--model", agent.model ?? parentModel, "--append-system-prompt", prompt];
    const thinking = agent.thinking ?? (agent.model ? undefined : parentThinking);
    if (thinking) argv.push("--thinking", thinking);
    argv.push("Task: " + task);
    const invocation = cliInvocation(argv);
    return new Promise((resolve) => {
        let report = "", stderr = "", failure = "";
        let settled = false;
        let stopRequested = false;
        let killTimer: ReturnType<typeof setTimeout> | undefined;
        const child = spawn(invocation.command, invocation.args, {
            cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
        });
        const timer = setTimeout(() => stop("Delegate timed out."), timeoutMs);
        const finish = (result: Outcome) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (killTimer) clearTimeout(killTimer);
            signal?.removeEventListener("abort", abort);
            resolve(result);
        };
        function stop(reason: string) {
            if (stopRequested) return;
            stopRequested = true;
            failure ||= reason;
            if (child.exitCode === null && child.signalCode === null) {
                child.kill("SIGTERM");
                killTimer = setTimeout(() => child.kill("SIGKILL"), 5000);
            }
        }
        const abort = () => stop("Delegate cancelled.");
        const lines = createInterface({ input: child.stdout });
        lines.on("line", (line) => {
            try {
                const event = JSON.parse(line);
                if (event.type !== "message_end" || event.message?.role !== "assistant") return;
                const msg = event.message;
                for (const k of Object.keys(usage) as (keyof Usage)[]) {
                    if (typeof msg.usage?.[k] === "number") usage[k] += msg.usage[k];
                }
                const text = (msg.content ?? []).filter((part: { type: string }) => part.type === "text")
                    .map((part: { text: string }) => part.text).join("\n");
                if (text) report = bounded(text);
                if (msg.stopReason === "error" || msg.stopReason === "aborted") failure ||= msg.errorMessage || msg.stopReason;
            } catch { /* Non-JSON diagnostics are ignored; exit status still applies. */ }
        });
        child.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-3000); });
        child.on("error", (error) => finish(fail(error.message)));
        child.on("close", (code) => {
            lines.close();
            if (failure || code !== 0 || !report) {
                finish(fail([failure || "Delegate did not complete successfully (exit " + code + ").", stderr, report].filter(Boolean).join("\n")));
            } else {
                finish({ agent: agent.name, ok: true, report, usage });
            }
        });
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) abort();
    });
}

export default function (pi: ExtensionAPI) {
    const agents = roster();
    if (!agents.size) return;
    pi.registerTool({
        name: "subagent",
        label: "Subagent",
        description: "Delegate bounded work to independent Pi CLI specialists. Use only when it adds value. " +
            Array.from(agents.values(), (a) => a.name + ": " + a.description).join("; "),
        parameters: Type.Object({
            tasks: Type.Array(Type.Object({
                agent: Type.String({ description: "Specialist name" }),
                task: Type.String({ minLength: 1, maxLength: maxTaskChars, description: "Objective, scope, constraints and required evidence" }),
            }), { minItems: 1, maxItems: maxParallel }),
        }),
        async execute(_id, input, signal, onUpdate, ctx) {
            if (!ctx.model) throw new Error("Select a model before delegating.");
            if (!input.tasks.length || input.tasks.length > maxParallel) throw new Error("Delegate one to four tasks.");
            const requests = input.tasks.map((t) => {
                const agent = agents.get(t.agent);
                if (!agent) throw new Error("Unknown specialist: " + t.agent);
                if (!t.task.trim() || t.task.length > maxTaskChars) throw new Error("Invalid delegated task length.");
                return { agent, task: t.task };
            });
            // Bash may modify the OS, even when a role's prompt requests read-only work.
            const sideEffects = requests.filter(({ agent }) => agent.tools.some((t) => ["bash", "edit", "write"].includes(t)));
            if (sideEffects.length) {
                if (!ctx.hasUI) throw new Error("Shell/write delegates require interactive approval; perform authorized work in the parent.");
                const approved = await ctx.ui.confirm(
                    "Approve specialist shell/write access?",
                    sideEffects.map(({ agent, task }) => agent.name + ": " + task).join("\n\n"),
                );
                if (!approved) throw new Error("Specialist shell/write access denied.");
            }
            const model = ctx.model.provider + "/" + ctx.model.id;
            const run = async ({ agent, task }: typeof requests[number]) => {
                onUpdate?.({ content: [{ type: "text", text: "Running " + agent.name + "..." }], details: { results: [], failed: false } });
                try {
                    return await executeAgent(agent, task, ctx.cwd, model, ctx.thinkingLevel, signal);
                } catch (error) {
                    return { agent: agent.name, ok: false, report: String(error), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
                }
            };
            const results: Outcome[] = [];
            if (sideEffects.length) {
                for (const request of requests) {
                    const result = await run(request);
                    results.push(result);
                    if (!result.ok || signal?.aborted) break;
                }
            } else {
                results.push(...await Promise.all(requests.map(run)));
            }
            const text = results.map((r) =>
                "## " + r.agent + " — " + (r.ok ? "completed" : "failed") + "\n" + r.report
                + "\nTokens: " + r.usage.input + " input, " + r.usage.output + " output, " + r.usage.cacheRead + " cache read, " + r.usage.cacheWrite + " cache write"
            ).join("\n\n");
            const incomplete = results.length !== requests.length;
            return {
                content: [{ type: "text", text: text + (incomplete ? "\nRemaining delegates were not run." : "") }],
                details: { results, failed: incomplete || results.some((r) => !r.ok) },
            };
        },
    });
    pi.on("tool_result", (event) => {
        if (event.toolName === "subagent" && (event.details as { failed?: boolean } | undefined)?.failed) return { isError: true };
    });
}
