import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { namedSecretFile } from "./agent/extensions/lib/secret-files.ts";
import { collectSecrets, mcpSecrets, redact } from "./agent/extensions/lib/secret-values.ts";
import { guardSecrets } from "./agent/extensions/secret-guard.ts";

const secret = "s3cr3t-Value/9+xyz";

async function project(run) {
  const root = mkdtempSync(join(tmpdir(), "secret-guard-"));
  try {
    mkdirSync(join(root, ".git"));
    mkdirSync(join(root, "api"));
    writeFileSync(join(root, "api", ".env"), `# note\nAPI_TOKEN="${secret}"\nDB_HOST=localhost\nDB_PORT=5432\nMODE=production\nDATABASE_URL=postgres://app:hunter2pass@db/x\n`);
    writeFileSync(join(root, ".env.example"), "API_TOKEN=example-placeholder\n");
    return await run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("commands that name a secret file are found", () => {
  for (const command of ["cat .env", "cat api/.env.local", "head -1 ./.ENV", "cat .e*", "cat .en?", "cat .[e]nv", "f=.env; cat $f", "git show HEAD:.env", "git show HEAD:api/.env",
    "grep KEY prod.env", "cat .e'n'v", "cat .e\\nv", "python -c \"print(open('.env').read())\"", "Get-Content .\\.env", "type C:\\app\\.env", "docker run --env-file=.env x", "cat ~/.pi/agent/auth.json", "cat ~/.ssh/id_ed25519", "cat {.env,x}", "cat<.env", "cat ~/.ssh/id_*", "cat *.pem", "cat server.key", "cat .n*rc", "cat i?_rsa", "cat ~/.config/mcp/mcp.json", "cat ~/.agents/servers/x.json", 'cat "C:\\Users\\me\\.config\\mcp\\mcp.json"', "cat C:\\Users\\me\\.agents\\servers\\x.json", 'cd "$APPDATA/ms-365-mcp-server" && cat *', "cat ~/.ssh/config", "cat ~/.s?h/config", "cat ~/.s\\sh/config", "cd ~/.config && cat mcp/mcp.json"]) {
    assert.ok(namedSecretFile(command), command);
  }
});
test("ordinary commands are left alone", () => {
  for (const command of ["cat .env.example", "node -e 'console.log(process.env.HOME)'", "grep -r import.meta.env src", "ls .github", "cat .gitignore", "cat .gith*", "npm test", "git diff", "env | sort", "python -m venv .venv", "rg environment", "cat *.json", "ls *", "rm -f *.log", "cat src/*.ts", "cat key.ts", "ls node_modules/@softeria/ms-365-mcp-server/dist", "cat src/.sshrc.md"]) {
    assert.equal(namedSecretFile(command), undefined, command);
  }
});
test("secret values are removed in every common form, ordinary settings stay", () => project(root => {
  const secrets = collectSecrets(root);
  const forms = [secret, JSON.stringify({ stdout: secret }), JSON.stringify(JSON.stringify({ a: secret })), Buffer.from(secret).toString("base64"), Buffer.from(secret).toString("hex"), encodeURIComponent(secret), "postgres://app:hunter2pass@db/x"];
  for (const form of forms) assert.match(redact(form, secrets), /\[secret removed\]/, form);
  assert.equal(redact("localhost 5432 production example-placeholder", secrets), "localhost 5432 production example-placeholder");
  assert.deepEqual(redact({ stdout: [`x ${secret}`], code: 0 }, secrets), { stdout: ["x [secret removed]"], code: 0 });
}));
test("credentials in MCP settings are recognised", () => {
  const found = mcpSecrets({ mcpServers: { bad: null, a: { url: "https://x.example/mcp/abc123def456ghi789jkl0/message", headers: { Authorization: "Bearer tok-1234567890" }, env: { API_KEY: "k-123456789", PYTHONUTF8: "1" }, oauth: { clientSecret: "GOCSPX-abc123", clientId: "plain" }, bearerToken: "!op read x" } } });
  assert.deepEqual(found.sort(), ["GOCSPX-abc123", "abc123def456ghi789jkl0", "k-123456789", "tok-1234567890"]);
});
test("weak passwords and ordinary words do not garble other files", async () => {
  const root = mkdtempSync(join(tmpdir(), "secret-guard-"));
  try {
    writeFileSync(join(root, ".env"), "DATABASE_URL=postgres://app:app@db/x\nPOSTGRES_PASSWORD=postgres\nAUTH_PROVIDER=firebase\nAUTH_URL=https://accounts.example.com/login\nPIN_TOKEN=8472910365\nSIGNING_SECRET=/9f+Ab/cd3+xyz==\n");
    const secrets = collectSecrets(root);
    const compose = "app: image: postgres:16 firebase https://accounts.example.com/login";
    assert.equal(redact(compose, secrets), compose);
    assert.equal(redact("8472910365 /9f+Ab/cd3+xyz==", secrets), "[secret removed] [secret removed]");
    assert.equal(redact("a\n-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----\nb", []), "a\n[secret removed]\nb");
    const handlers = {};
    guardSecrets({ on: (name, handler) => { handlers[name] = handler; } });
    const readTool = path => handlers.tool_call({ toolName: "read", input: { path } }, { cwd: root, hasUI: false });
    for (const path of ["~/.config/mcp/mcp.json", join(homedir(), ".agents", "servers", "x.json"), "~/AppData/Roaming/ms-365-mcp-server/x"]) assert.equal((await readTool(path)).block, true, path);
    assert.equal((await readTool(pathToFileURL(join(homedir(), ".ssh", "config")).href)).block, true);
    assert.equal((await readTool("@~/.ssh/config")).block, true);
    assert.equal(await readTool("a.yml"), undefined);
    const search = path => handlers.tool_call({ toolName: "grep", input: { pattern: "x", path } }, { cwd: root, hasUI: false });
    assert.equal((await search("~")).block, true);
    assert.equal((await search(process.env.APPDATA ?? "~/AppData/Roaming")).block, true);
    const shell = command => handlers.tool_call({ toolName: "bash", input: { command } }, { cwd: root, hasUI: false });
    for (const command of ["ls\ncat .env", "ls a\rcat .env", "git\nstatus .env"]) assert.equal((await shell(command)).block, true, command);
    assert.equal(await shell("ls -la .env"), undefined);
    assert.equal(await search(undefined), undefined);
    assert.equal((await handlers.tool_call({ toolName: "x", input: { command: "ls a", path: "~/.ssh/config" } }, { cwd: root, hasUI: false })).block, true);
    const write = (toolName, input) => handlers.tool_call({ toolName, input }, { cwd: root, hasUI: false });
    writeFileSync(join(root, "a.yml"), "x");
    assert.equal((await write("write", { path: "a.yml", content: "image: [secret removed]:16" })).block, true);
    assert.equal((await write("edit", { path: "a.yml", edits: [{ newText: "[secret removed]" }] })).block, true);
    assert.equal(await write("write", { path: "a.yml", content: "image: x" }), undefined);
    assert.equal((await write("write", { path: "~/.agents/servers/new.json", content: "{}" })).block, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("without a user to ask, the command is blocked; results are cleaned from a subfolder too", () => project(async root => {
  const handlers = {};
  guardSecrets({ on: (name, handler) => { handlers[name] = handler; } });
  const ask = answer => ({ hasUI: true, cwd: root, ui: { confirm: async () => answer } });
  const call = { input: { command: "cat api/.env" } };
  assert.equal((await handlers.tool_call(call, { hasUI: false })).block, true);
  assert.equal((await handlers.tool_call(call, ask(false))).block, true);
  assert.equal(await handlers.tool_call(call, ask(true)), undefined);
  assert.equal(await handlers.tool_call({ input: { command: "git check-ignore .env" } }, { hasUI: false }), undefined);
  assert.equal((await handlers.tool_call({ input: { command: "ls .env; cat .env" } }, { hasUI: false })).block, true);
  const result = handlers.tool_result({ content: [{ type: "text", text: secret }], details: { stdout: secret } }, { cwd: join(root, "api") });
  assert.ok(!JSON.stringify(result).includes(secret));
}));
