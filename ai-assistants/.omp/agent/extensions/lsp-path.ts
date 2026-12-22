import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

// install.nu keeps language servers here. OMP finds servers by name on PATH, so add the folders to
// this process only; they come last, so the user's own tools win. Linux uses system packages.
const runtime = join(homedir(), ".omp/lsp-runtime");
const folders = ["go", "lua/bin", "node/node_modules/.bin"].map(folder => join(runtime, folder)).filter(existsSync);

export default function (_omp: ExtensionAPI) {
    const current = (process.env.PATH ?? "").split(delimiter);
    process.env.PATH = [...current, ...folders.filter(folder => !current.includes(folder))].join(delimiter);
}
