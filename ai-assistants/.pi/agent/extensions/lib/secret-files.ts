import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The one list of files that hold secrets, as names with "*". Names after the first are samples for wildcard checks.
const envFiles = [[".env"], [".envrc"], [".env.*", ".env.local", ".env.production", ".env.development"], ["*.env", "prod.env"]];
const keyFiles = [["*.pem", "x.pem"], ["*.key", "x.key"], [".npmrc"], [".netrc"], [".pypirc"], ["id_rsa"], ["id_dsa"], ["id_ecdsa"], ["id_ed25519"], ["auth.json"]];

export const secretFileGlobs = [...envFiles, ...keyFiles].map(([glob]) => glob);
const privateNames = [".ssh", ".aws", ".kube", ".gnupg", ".git-credentials", ".config", ".agents", "ms-365-mcp-server"];
// "*.json" is too common to block for auth.json, and its values are removed anyway.
const samples = [...envFiles, ...keyFiles].flatMap(names => names.length > 1 ? names.slice(1) : names).filter(name => name !== "auth.json").concat(privateNames);
const template = /\.(example|sample|template|dist|defaults?)$/i;
const envProperty = /(^|\.)(process|meta|os|deno|bun)\.env(\.\w+)*$/i;
// Folders outside a project that hold sign-ins. The Outlook server's npm package has the same name as its sign-in folder.
const privatePlace = /\.config[\\/]+(mcp|gh)\b|\.agents[\\/]+servers\b|(?<!@softeria[\\/]+)\bms-365-mcp-server\b|\.(ssh|aws|kube|gnupg)(?![\w.-])|\.git-credentials\b|\bcd\s+\S*\.(config|agents)[\\/]*(?=$|[\s;&|])/i;

const envPatterns = envFiles.map(([glob]) => globPattern(glob));
const keyPatterns = keyFiles.map(([glob]) => globPattern(glob));

export function isEnvFile(name: string): boolean {
  return !template.test(name) && !envProperty.test(name) && envPatterns.some(pattern => pattern.test(name));
}

export function isSecretFile(name: string): boolean {
  return isEnvFile(name) || !template.test(name) && keyPatterns.some(pattern => pattern.test(name));
}

/** The file a tool opens for a path, which may start with "@", "~" or "file:" or lead through a link. */
export function openedPath(cwd: string, path: string): string {
  const plain = path.trim().replace(/^@/, "");
  const full = resolve(cwd, /^file:/i.test(plain) ? fileURLToPath(plain) : plain.replace(/^~(?=$|[\\/])/, homedir()));
  return realPath(full);
}

function realPath(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    // A file that does not exist yet: resolve the folder it would be in.
    return dirname(path) === path ? path : join(realPath(dirname(path)), basename(path));
  }
}

export function isInside(folder: string, path: string): boolean {
  const way = relative(folder, path);
  return way === "" || !way.startsWith("..") && !isAbsolute(way);
}

function privateLocations(): string[] {
  const appData = process.env.APPDATA ?? join(homedir(), "AppData", "Roaming");
  return [...privateNames.map(name => join(homedir(), name)), join(appData, "ms-365-mcp-server")];
}

/** The private folder a file tool would open, or search through when it starts above one. */
export function privatePath(cwd: string, path: string, searches: boolean): string | undefined {
  const target = openedPath(cwd, path);
  const startsAbove = searches && privateLocations().some(place => isInside(target, realPath(place)));
  return startsAbove || privatePlace.test(target) || privatePlace.test(path) ? target : undefined;
}

/** The first secret file a shell command names, also as a wildcard such as ".e*". */
export function namedSecretFile(command: string): string | undefined {
  // Quotes and escapes inside a word do not change which file it names: .e"n"v, .e\nv.
  const plain = command.replace(/["'`^]/g, "").replace(/\\(?=[^\\/]*$|[a-z]*v\b)/gi, "");
  if ([command, plain, plain.replaceAll("\\", "")].some(text => privatePlace.test(text))) return "in a private settings or sign-in folder";
  return [command, plain]
    .flatMap(text => text.split(/[\s"'`=:;,|&<>()\\/{}@]+/))
    .find(word => isSecretFile(word) || couldNameSecretFile(word));
}

function couldNameSecretFile(word: string): boolean {
  if (!/[*?[]/.test(word) || !/[a-z]/i.test(word)) return false;
  try {
    const pattern = globPattern(word);
    // A shell wildcard does not match a leading dot.
    return samples.some(name => pattern.test(name) && (!name.startsWith(".") || /^[.[]/.test(word)));
  } catch {
    return true;
  }
}

function globPattern(glob: string): RegExp {
  const pattern = glob.replace(/[.+^$()|\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".").replace(/\[!/g, "[^");
  return new RegExp(`^${pattern}$`, "i");
}
