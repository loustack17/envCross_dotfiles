// Apply version-controlled defaults without making Pi's mutable settings a Git worktree file.
import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

function plain(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }

function mergeDefaults(defaults, local) {
  if (!plain(defaults) || !plain(local)) return local === undefined ? defaults : local;
  return Object.fromEntries([...new Set([...Object.keys(defaults), ...Object.keys(local)])].map(key => [key, mergeDefaults(Object.hasOwn(defaults,key) ? defaults[key] : undefined, Object.hasOwn(local,key) ? local[key] : undefined)]));
}

function packageKey(entry) {
  const source = typeof entry === "string" ? entry : entry?.source;
  if (typeof source !== "string") throw new Error("Invalid Pi package entry");
  const npm = /^npm:((?:@[^/]+\/)?[^@]+)(?:@.+)?$/.exec(source);
  return npm ? "npm:" + npm[1] : source;
}

const sourceOf = entry => typeof entry === "string" ? entry : entry.source;
const isPinned = entry => sourceOf(entry) !== packageKey(entry);

/** Local entries win, but one without a version takes the reviewed version: an unpinned package updates itself. */
function mergePackages(defaults, local) {
  const byName = new Map(defaults.map(entry => [packageKey(entry), entry]));
  for (const entry of local) {
    const reviewed = byName.get(packageKey(entry));
    const source = reviewed && !isPinned(entry) ? sourceOf(reviewed) : sourceOf(entry);
    byName.set(packageKey(entry), typeof entry === "string" ? source : { ...entry, source });
  }
  return [...byName.values()];
}

function reconcile(template, profile, local) {
  const result = mergeDefaults(mergeDefaults(template, profile.settings), local);
  result.skills = [...new Set([...template.skills ?? [], ...local.skills ?? []])];
  result.packages = mergePackages([...template.packages, ...profile.packages], local.packages ?? []);
  return result;
}

function mergeLsp(defaults, local) {
  const result = mergeDefaults(defaults, local);
  const servers = new Map(defaults.servers.map(s => [s.id, s]));
  for (const s of local.servers ?? []) {
    if (!plain(s) || typeof s.id !== "string") throw new Error("Invalid local LSP server");
    servers.set(s.id, s);
  }
  result.servers = [...servers.values()];
  return result;
}

// pi-lsp has no placeholder for the agent directory. Servers start there because Windows looks for
// an executable in the working directory first, so a repository could supply its own node.exe.
function resolveAgentDir(lsp, agent) {
  const dir = agent.replaceAll("\\", "/");
  return { ...lsp, servers: lsp.servers.map(s => ({ ...s, cwd: s.cwd.replace("{agentDir}", dir), args: s.args.map(arg => arg.replace("{agentDir}", dir)) })) };
}

export { reconcile, mergeLsp, resolveAgentDir };

const keptBackups = 3;
const here = path.dirname(fileURLToPath(import.meta.url));
const normalize = p => process.platform === "win32" ? path.normalize(p).toLowerCase() : path.normalize(p);
function readObject(file) {
  const value = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (!plain(value)) throw new Error("Expected a JSON object: " + file);
  return value;
}
function lstat(file) {
  try { return fs.lstatSync(file); } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}
function plan(file, source, update) {
  const stat = lstat(file);
  if (stat && !stat.isFile() && !stat.isSymbolicLink()) throw new Error("Not a file: " + file);
  if (stat?.isSymbolicLink() && (!source || normalize(fs.realpathSync(file)) !== normalize(fs.realpathSync(source)))) {
    throw new Error("Refusing to replace an unrelated symlink: " + file);
  }
  const local = stat ? readObject(file) : {};
  const desired = update(local);
  return { file, stat, local, desired, changed: !stat || stat.isSymbolicLink() || !isDeepStrictEqual(local, desired) };
}
function removeOldBackups(dir, name) {
  const isOurs = file => file.startsWith(name + ".") && /\.[0-9a-f-]{36}\.bak$/.test(file);
  const newestFirst = fs.readdirSync(dir).filter(isOurs).map(file => path.join(dir, file)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  for (const old of newestFirst.slice(keptBackups)) fs.unlinkSync(old);
}
function apply(item) {
  if (!item.changed) return;
  const { file, stat, desired } = item;
  const nonce = randomUUID();
  const temp = file + ".envcross-" + nonce + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(desired, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  try {
    if (stat) {
      const backupDir = path.join(path.dirname(file), "envcross-backups");
      fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
      if (!fs.lstatSync(backupDir).isDirectory() || fs.lstatSync(backupDir).isSymbolicLink()) throw new Error("Unsafe backup directory");
      const backup = path.join(backupDir, path.basename(file) + "." + nonce + ".bak");
      fs.writeFileSync(backup, fs.readFileSync(file), { mode: 0o600, flag: "wx" });
      console.log("Backup: " + backup);
      removeOldBackups(backupDir, path.basename(file));
    }
    // Rename replaces the entry, not the linked target. If it fails, the old entry stays.
    fs.renameSync(temp, file);
    console.log("Applied: " + file);
  } finally {
    if (lstat(temp)) fs.unlinkSync(temp);
  }
}
function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--dry-run")) throw new Error("Only --dry-run is supported");
  const dryRun = args.includes("--dry-run");
  const agent = path.resolve(homedir(), ".pi", "agent");
  if (process.env.PI_CODING_AGENT_DIR && normalize(path.resolve(process.env.PI_CODING_AGENT_DIR)) !== normalize(agent)) {
    throw new Error("PI_CODING_AGENT_DIR differs from the dotfiles installer target; refusing to apply.");
  }
  const repo = normalize(fs.realpathSync(path.resolve(here, "../..")));
  // Reject an agent directory redirected into the Git tree, including an ancestor junction.
  let ancestor = agent;
  while (!lstat(ancestor)) ancestor = path.dirname(ancestor);
  const resolvedAgent = normalize(path.resolve(fs.realpathSync(ancestor), path.relative(ancestor, agent)));
  const relative = path.relative(repo, resolvedAgent);
  if (!relative || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative))) {
    throw new Error("Agent directory resolves inside dotfiles; refusing to write runtime files there.");
  }
  const templatePath = path.join(here, "agent", "settings.json");
  const template = readObject(templatePath);
  const profile = readObject(path.join(here, "engineering-profile.json"));
  const plans = [
    plan(path.join(agent, "settings.json"), templatePath, local => reconcile(template, profile, local)),
    plan(path.join(agent, "usage.json"), null, local => mergeDefaults(profile.usage, local)),
    plan(path.join(agent, "lsp.json"), null, local => mergeLsp(resolveAgentDir(profile.lsp, agent), local)),
  ];
  if (!dryRun) fs.mkdirSync(agent, { recursive: true, mode: 0o700 });
  for (const item of plans) {
    if (dryRun) console.log((item.changed ? "Would update: " : "Unchanged: ") + item.file);
    else apply(item);
  }
  console.log("Configured package sources: " + plans[0].desired.packages.map(packageKey).join(", "));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error("Pi profile: " + error.message); process.exitCode = 1; }
}
