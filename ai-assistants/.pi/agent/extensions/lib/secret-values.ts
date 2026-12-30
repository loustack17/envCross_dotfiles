import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { isEnvFile } from "./secret-files.ts";

export const removed = "[secret removed]";
const minLength = 8;
const maxDepth = 5;
const maxFolders = 3000;
const skippedFolders = new Set(["node_modules", ".git", ".venv", "venv", "dist", "build", "target", "bin", "obj", ".next", ".code-review-graph"]);
const secretName = /(secret|token|passw|pwd|passphrase|credential|private|api_?key|access_?key|_key$|^key$|auth|dsn|connection_?string|webhook|salt)/i;
const privateKey = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const savedPassword = /(?:_authToken|_auth|_password|password)[ \t]*[=:\s][ \t]*"?([^\s"]+)|:\/\/[^/\s:@]*:([^@\s]+)@/gi;
const home = (...parts: string[]) => join(homedir(), ...parts);

/** Every known secret in the forms a command could print it. */
export function collectSecrets(cwd: string): string[] {
  const values = [...projectSecrets(cwd), ...longStrings(readJson(home(".pi", "agent", "auth.json"))), ...mcpFiles().flatMap(file => mcpSecrets(readJson(file))), ...toolPasswords(), ...environmentSecrets()];
  // Longest first, so a secret that contains another one is removed whole.
  return [...new Set(values.flatMap(printedForms))].sort((a, b) => b.length - a.length);
}

export function redact<T>(value: T, secrets: string[]): T {
  if (typeof value === "string") return secrets.reduce((text, secret) => text.replaceAll(secret, () => removed), value.replace(privateKey, removed)) as T;
  if (Array.isArray(value)) return value.map(item => redact(item, secrets)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(item, secrets)])) as T;
  }
  return value;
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

function projectSecrets(cwd: string): string[] {
  // The working folder comes first: its checkout can be as large as a home folder kept in Git.
  const folders = new Set([resolve(cwd), checkoutOf(cwd)]);
  const files = new Set([...folders].flatMap(envFilesIn));
  return [...files].flatMap(file => envSecrets(readText(file)));
}

function toolPasswords(): string[] {
  const passwords = [".npmrc", ".netrc", ".pypirc", ".git-credentials"]
    .flatMap(file => [...readText(home(file)).matchAll(savedPassword)].map(match => match[1] ?? match[2]))
    .filter(value => isSecretValue("password", value));
  return [...passwords, ...[home(".aws", "credentials"), home(".config", "gh", "hosts.yml")].flatMap(file => envSecrets(readText(file)))];
}

function environmentSecrets(): string[] {
  return Object.entries(process.env).flatMap(([name, value]) => value && secretName.test(name) && isSecretValue(name, value) ? [value] : []);
}

function envSecrets(text: string): string[] {
  return text.split(/\r?\n/).flatMap(line => {
    const [, name, raw] = /^\s*(?:export\s+)?([\w.-]+)\s*[=:]\s*(.*?)\s*$/.exec(line) ?? [];
    if (!raw) return [];
    const value = /^(["'])(.*?)\1/.exec(raw)?.[2] ?? raw.replace(/\s+#.*$/, "");
    const urlPassword = /^[a-z][\w+.-]*:\/\/[^/\s:@]*:([^@\s]+)@/i.exec(value)?.[1] ?? "";
    return [...isSecretValue("password", urlPassword) ? [urlPassword] : [], ...isSecretValue(name, value) ? [value] : []];
  });
}

/** Ordinary words such as "postgres" stay visible even as a password: removing them would garble normal files. */
function isSecretValue(name: string, value: string): boolean {
  const isWord = value.length < 20 && /^[a-z]+([-_. ][a-z]+)*$/i.test(value);
  if (value.length < minLength || isWord) return false;
  if (!secretName.test(name)) return value.length >= 20 && !/[\s/]/.test(value) && /\d/.test(value) && /[a-z]/i.test(value);
  const isPlainUrl = /^[a-z][\w+.-]*:\/\//i.test(value) && !/webhook|dsn|connection/i.test(name);
  return !isPlainUrl && !existsSync(value);
}

function longStrings(value: unknown): string[] {
  if (typeof value === "string") return value.length >= 20 && !/\s|:\/\//.test(value) ? [value] : [];
  return value && typeof value === "object" ? Object.values(value).flatMap(longStrings) : [];
}

function printedForms(value: string): string[] {
  const json = JSON.stringify(value).slice(1, -1);
  const bytes = Buffer.from(value);
  return [value, json, JSON.stringify(json).slice(1, -1), encodeURIComponent(value), bytes.toString("base64").replace(/=+$/, ""), bytes.toString("hex")];
}

function envFilesIn(root: string): string[] {
  const files: string[] = [];
  const queue = [{ folder: root, depth: 0 }];
  for (let visited = 0; queue.length && visited < maxFolders; visited++) {
    const { folder, depth } = queue.shift()!;
    for (const entry of entriesOf(folder)) {
      const path = join(folder, entry.name);
      if (!entry.isDirectory()) {
        if (isEnvFile(entry.name)) files.push(path);
      } else if (depth < maxDepth && !skippedFolders.has(entry.name.toLowerCase())) queue.push({ folder: path, depth: depth + 1 });
    }
  }
  return files;
}

function mcpFiles(): string[] {
  const servers = home(".agents", "servers");
  return [home(".config", "mcp", "mcp.json"), ...entriesOf(servers).map(entry => join(servers, entry.name))];
}

function checkoutOf(cwd: string): string {
  for (let folder = resolve(cwd); ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (dirname(folder) === folder) return resolve(cwd);
  }
}

// A file or folder that is missing or cannot be read holds nothing the agent could print either.
function entriesOf(folder: string) {
  try { return readdirSync(folder, { withFileTypes: true }); } catch { return []; }
}
function readText(file: string): string {
  try { return readFileSync(file, "utf8"); } catch { return ""; }
}
function readJson(file: string): unknown {
  try { return JSON.parse(readText(file)); } catch { return undefined; }
}
