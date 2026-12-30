import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectSecrets, guardSecrets, namedSecretFile, redact } from "./agent/extensions/secret-guard.ts";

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
    "grep KEY prod.env", "cat .e'n'v", "cat .e\\nv", "python -c \"print(open('.env').read())\"", "Get-Content .\\.env", "type C:\\app\\.env", "docker run --env-file=.env x", "cat ~/.pi/agent/auth.json", "cat ~/.ssh/id_ed25519", "cat {.env,x}", "cat<.env"]) {
    assert.ok(namedSecretFile(command), command);
  }
});
test("ordinary commands are left alone", () => {
  for (const command of ["cat .env.example", "node -e 'console.log(process.env.HOME)'", "grep -r import.meta.env src", "ls .github", "cat .gitignore", "ls .g*", "npm test", "git diff", "env | sort", "python -m venv .venv", "rg environment"]) {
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
