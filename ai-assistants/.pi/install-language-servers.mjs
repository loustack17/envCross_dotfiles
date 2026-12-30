// Install the language servers that engineering-profile.json configures for pi-lsp, and the Outlook server.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (args.some(arg => !["--dry-run", "--force"].includes(arg))) throw new Error("Only --dry-run and --force are supported");
const dryRun = args.includes("--dry-run");
const force = args.includes("--force");

const windows = process.platform === "win32";

function onPath(command) {
  return spawnSync(windows ? "where.exe" : "which", [command], { stdio: "ignore" }).status === 0;
}

function install(name, installed, tool, toolArgs, options = {}) {
  if (installed && !force) return console.log(`${name}: already installed`);
  if (dryRun) return console.log(`${name}: would run ${tool} ${toolArgs.join(" ")}`);
  if (!onPath(tool)) return console.warn(`${name}: skipped, ${tool} is not installed`);
  options.prepare?.();
  const result = spawnSync(tool, toolArgs, { cwd: options.cwd, shell: options.shell, stdio: "inherit" });
  if (result.status === 0) return console.log(`${name}: installed`);
  console.error(`${name}: installation failed`);
  process.exitCode = 1;
}

/** Installs a folder with a lock file under ~/.pi/agent, so no project folder can influence what runs. */
function installLocked(name, folder, script) {
  const source = path.join(path.dirname(fileURLToPath(import.meta.url)), folder);
  const runtime = path.join(homedir(), ".pi", "agent", folder);
  const manifests = ["package.json", "package-lock.json", script];
  const current = fs.existsSync(path.join(runtime, "node_modules")) && manifests.every(file =>
    fs.existsSync(path.join(runtime, file)) && fs.readFileSync(path.join(runtime, file)).equals(fs.readFileSync(path.join(source, file))));
  install(name, current, "npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: runtime,
    shell: windows, // npm is a .cmd file on Windows.
    prepare() {
      fs.mkdirSync(runtime, { recursive: true });
      for (const file of manifests) fs.copyFileSync(path.join(source, file), path.join(runtime, file));
    },
  });
}

installLocked("Python and TypeScript language servers", "lsp-runtime", "lsp-drive-letter.mjs");
installLocked("Outlook server", "outlook-runtime", "start.mjs");
install("Go language server", onPath("gopls"), "go", ["install", "golang.org/x/tools/gopls@v0.25.0"]);
// csharp-ls 0.29 and later need .NET 11.
install("C# language server", onPath("csharp-ls"), "dotnet", ["tool", "install", "--global", "csharp-ls", "--version", "0.28.0"]);
