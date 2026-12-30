import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

// Keeps secret values away from the model. pi-guard covers the file tools, but it allows cat, grep and
// similar commands on every file. This adds two layers for the shell:
//   1. A command that names a secret file needs approval, or is blocked where nobody can be asked.
//   2. Values from the project's secret files are removed from every tool result, however they were read.
// These are guardrails. A program the agent runs can still send a secret over the network; only a
// container, WSL or keeping secrets out of the project prevents that.
const template = /\.(example|sample|template|dist|defaults?)$/i;
const envFile = /^(\.env(\..+)?|.+\.env)$/i;
const envProperty = /(^|\.)(process|meta|os|deno|bun)\.env(\.\w+)*$/i;
const otherSecretFile = /^(auth\.json|\.npmrc|\.netrc|\.pypirc|id_(rsa|dsa|ecdsa|ed25519)|.+\.(pem|key))$/i;
// Used to test wildcards. auth.json is missing on purpose: *.json is too common, and its values are removed anyway.
const examples = [".env", ".env.local", ".env.production", ".env.development", "prod.env", ".npmrc", ".netrc", ".pypirc", "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519", "x.pem", "x.key"];
const privateKey = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const secretName = /(secret|token|passw|pwd|passphrase|credential|private|api_?key|access_?key|_key$|^key$|auth|dsn|connection_?string|webhook|salt)/i;
const skippedFolders = new Set(["node_modules", ".git", ".venv", "venv", "dist", "build", "target", "bin", "obj", ".next", ".code-review-graph"]);
const maxDepth = 5;
const maxFolders = 3000;
// Folders outside a project that hold sign-ins. The Outlook server's npm package has the same name as its sign-in folder.
const privatePlace = /\.config[\\/]+(mcp|gh)\b|\.agents[\\/]+servers\b|(?<!@softeria[\\/]+)\bms-365-mcp-server\b|\.(ssh|aws|kube|gnupg)(?![\w.-])|\.git-credentials\b/i;
const privateMcpConfig = join(homedir(), ".config", "mcp", "mcp.json");
const minLength = 8;
const removed = "[secret removed]";

export function isSecretFile(name: string): boolean {
  return !template.test(name) && !envProperty.test(name) && (envFile.test(name) || otherSecretFile.test(name));
}

/** The first secret file a shell command names, also as a wildcard such as ".e*". */
export function namedSecretFile(command: string): string | undefined {
  // Quotes and escapes inside a word do not change which file it names: .e"n"v, .e\nv.
  const plain = command.replace(/["'`^]/g, "").replace(/\\(?=[^\\/]*$|[a-z]*v\b)/gi, "");
  if (privatePlace.test(command) || privatePlace.test(plain)) return "in a private settings or sign-in folder";
  for (const text of [command, plain]) {
    for (const word of text.split(/[\s"'`=:;,|&<>()\\/{}@]+/)) {
      if (isSecretFile(word)) return word;
      if (/[*?[]/.test(word) && /[a-z]/i.test(word) && couldMatchSecret(word)) return word;
    }
  }
  return undefined;
}

function couldMatchSecret(glob: string): boolean {
  const pattern = glob.replace(/[.+^$()|\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".").replace(/\[!/g, "[^");
  try {
    const matcher = new RegExp(`^${pattern}$`, "i");
    // A shell wildcard does not match a leading dot.
    return examples.some(name => matcher.test(name) && (!name.startsWith(".") || /^[.[]/.test(glob)));
  } catch {
    return true;
  }
}

// These only report names, so they may mention a secret file.
const namesOnly = /^\s*(ls|test|\[|stat|git\s+(check-ignore|status|ls-files|rm\s+--cached))\s[^|&;<>`$()\n]*$/;

/** Values worth hiding. Ordinary words such as "postgres" stay visible even as a password: removing them would garble normal files. */
function secretsIn(text: string): string[] {
  const found: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [, name, raw] = /^\s*(?:export\s+)?([\w.-]+)\s*[=:]\s*(.*?)\s*$/.exec(line) ?? [];
    if (!raw) continue;
    const value = /^(["'])(.*?)\1/.exec(raw)?.[2] ?? raw.replace(/\s+#.*$/, "");
    const password = /^[a-z][\w+.-]*:\/\/[^/\s:@]*:([^@\s]+)@/i.exec(value)?.[1];
    if (password && isSecretValue("password", password)) found.push(password);
    if (isSecretValue(name, value)) found.push(value);
  }
  return found;
}

function isSecretValue(name: string, value: string): boolean {
  if (value.length < minLength || /^[a-z]+([-_. ][a-z]+)*$/i.test(value) && value.length < 20) return false;
  if (secretName.test(name)) return !existsSync(value) && (!/^[a-z][\w+.-]*:\/\//i.test(value) || /webhook|dsn|connection/i.test(name));
  return value.length >= 20 && !/[\s/]/.test(value) && /\d/.test(value) && /[a-z]/i.test(value);
}

function secretStrings(value: unknown): string[] {
  if (typeof value === "string") return value.length >= 20 && !/[\s]|:\/\//.test(value) ? [value] : [];
  return value && typeof value === "object" ? Object.values(value).flatMap(secretStrings) : [];
}

function mcpConfigs(): string[] {
  const servers = join(homedir(), ".agents", "servers");
  try {
    return [privateMcpConfig, ...readdirSync(servers).map(name => join(servers, name))];
  } catch {
    return [privateMcpConfig];
  }
}

/** Credentials in MCP settings: headers, environment values, named secrets, and long identifiers in a URL. */
export function mcpSecrets(value: unknown, name = "", parent = ""): string[] {
  if (typeof value === "string") {
    if (/^!|^\$/.test(value)) return [];
    if (name === "url") return value.split(/[/?&=#]/).filter(part => isSecretValue("", part));
    const plain = value.replace(/^(Bearer|Basic|token)\s+/i, "");
    return isSecretValue(parent === "headers" ? "secret" : name, plain) ? [plain] : [];
  }
  return value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => mcpSecrets(item, Array.isArray(value) ? name : key, name)) : [];
}

function secretFiles(root: string): string[] {
  const files: string[] = [];
  const queue: [string, number][] = [[root, 0]];
  for (let visited = 0; queue.length && visited < maxFolders; visited++) {
    const [folder, depth] = queue.shift()!;
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (depth < maxDepth && !skippedFolders.has(entry.name.toLowerCase())) queue.push([join(folder, entry.name), depth + 1]);
      } else if (!template.test(entry.name) && envFile.test(entry.name)) files.push(join(folder, entry.name));
    }
  }
  return files;
}

/** The checkout that contains the folder, or the folder itself. */
function projectRoot(cwd: string): string {
  for (let folder = resolve(cwd); ; folder = dirname(folder)) {
    try {
      statSync(join(folder, ".git"));
      return folder;
    } catch {
      if (dirname(folder) === folder) return resolve(cwd);
    }
  }
}

export function collectSecrets(cwd: string): string[] {
  const values: string[] = [];
  // The working folder comes first: its checkout can be as large as a home folder kept in Git.
  const folders = new Set([resolve(cwd), projectRoot(cwd)]);
  for (const file of new Set([...folders].flatMap(secretFiles))) {
    try {
      values.push(...secretsIn(readFileSync(file, "utf8")));
    } catch { /* The file disappeared or cannot be read. */ }
  }
  try {
    values.push(...secretStrings(JSON.parse(readFileSync(join(homedir(), ".pi", "agent", "auth.json"), "utf8"))));
  } catch { /* Pi has no saved sign-ins. */ }
  for (const file of mcpConfigs()) {
    try {
      values.push(...mcpSecrets(JSON.parse(readFileSync(file, "utf8"))));
    } catch { /* The file is missing or not valid JSON. */ }
  }
  for (const file of [".npmrc", ".netrc", ".pypirc"]) {
    try {
      const text = readFileSync(join(homedir(), file), "utf8");
      values.push(...[...text.matchAll(/(?:_authToken|_auth|_password|password)[ \t]*[=:\s][ \t]*"?([^\s"]+)/gi)].map(match => match[1]).filter(value => isSecretValue("password", value)));
    } catch { /* This tool has no saved sign-in. */ }
  }
  for (const [name, value] of Object.entries(process.env)) {
    if (value && secretName.test(name) && isSecretValue(name, value)) values.push(value);
  }
  const forms = values.flatMap(value => {
    const json = JSON.stringify(value).slice(1, -1);
    return [value, json, JSON.stringify(json).slice(1, -1), encodeURIComponent(value),
      Buffer.from(value).toString("base64").replace(/=+$/, ""), Buffer.from(value).toString("hex")];
  });
  // Longest first, so a secret that contains another one is removed whole.
  return [...new Set(forms)].sort((a, b) => b.length - a.length);
}

export function redact<T>(value: T, secrets: string[]): T {
  if (typeof value === "string") return secrets.reduce((text, secret) => text.includes(secret) ? text.split(secret).join(removed) : text, value.replace(privateKey, removed)) as T;
  if (Array.isArray(value)) return value.map(item => redact(item, secrets)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(item, secrets)])) as T;
  }
  return value;
}

function fileContains(path: string, text: string) {
  try {
    return readFileSync(path, "utf8").includes(text);
  } catch {
    return false;
  }
}

/** With askUser off, a command that names a secret file is always blocked. */
export function guardSecrets(pi: ExtensionAPI, askUser = true) {
  pi.on("tool_call", async (event, ctx: ExtensionContext) => {
    try {
      if (event.toolName === "edit" || event.toolName === "write") {
        const { path, content, edits } = event.input as { path?: string; content?: string; edits?: { newText?: string }[] };
        const writesMarker = [content, ...(edits ?? []).map(edit => edit.newText)].some(text => text?.includes(removed));
        if (writesMarker && !fileContains(resolve(ctx.cwd, String(path)), removed)) {
          return { block: true, reason: `The new text contains "${removed}", which stands for a value hidden from you. Writing it would destroy the real value. Edit only the other lines.` };
        }
      }
      const { command, path } = event.input as { command?: unknown; path?: unknown };
      const target = typeof command === "string" ? command : typeof path === "string" ? resolve(ctx.cwd, path.replace(/^~/, homedir())) : "";
      if (namesOnly.test(target)) return;
      // pi-guard has rules for secret files in the file tools, but none for these folders.
      const file = typeof command === "string" ? namedSecretFile(command) : privatePlace.test(target) ? target : undefined;
      if (!file) return;
      const reason = `This names the secret file ${file}. Work from .env.example or ask the user; do not try another way to read it.`;
      if (!askUser || !ctx.hasUI) return { block: true, reason };
      const allowed = await ctx.ui.confirm("Use of a secret file", `${file} in:\n${target}\n\nKnown secret values are still removed from the output.`);
      return allowed ? undefined : { block: true, reason };
    } catch (error) {
      return { block: true, reason: `The secret file check failed: ${(error as Error).message}` };
    }
  });
  pi.on("tool_result", (event, ctx) => {
    try {
      const secrets = collectSecrets(ctx.cwd);
      const content = redact(event.content, secrets);
      const details = redact(event.details, secrets);
      if (JSON.stringify([content, details]) !== JSON.stringify([event.content, event.details])) return { content, details } as any;
    } catch (error) {
      return { content: [{ type: "text" as const, text: `Output withheld: secrets could not be removed (${(error as Error).message}).` }], details: undefined, isError: true };
    }
  });
}

export default function (pi: ExtensionAPI) {
  guardSecrets(pi);
}
