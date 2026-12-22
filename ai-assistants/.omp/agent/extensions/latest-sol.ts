import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const configFile = join(homedir(), ".omp/agent/config.yml");
const solId = /^gpt-(\d+(?:\.\d+)*)-sol$/;
const solInConfig = /(?<=openai-codex\/)gpt-\d+(?:\.\d+)*-sol(?![\w.-])/g;

// OMP matches a bare "sol" by recent use, not by version, so config.yml names the version and this keeps it current.
export default function (omp: ExtensionAPI) {
    omp.on("session_start", (_event, ctx) => {
        if (ctx.agent.kind !== "main") return;

        const newest = ctx.modelRegistry.getAvailable()
            .filter(model => model.provider === "openai-codex")
            .flatMap(model => solId.exec(model.id)?.[1] ?? [])
            .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
            .at(-1);
        if (!newest) return;

        const config = readFileSync(configFile, "utf8");
        const updated = config.replace(solInConfig, current => {
            const version = solId.exec(current)![1];
            return version.localeCompare(newest, "en", { numeric: true }) < 0 ? `gpt-${newest}-sol` : current;
        });
        if (updated === config) return;

        writeFileSync(configFile, updated);
        if (ctx.hasUI) ctx.ui.notify(`Model roles now use gpt-${newest}-sol, starting with the next session.`, "info");
    });
}
