import test from "node:test";
import assert from "node:assert/strict";
import { reconcile, mergeLsp, resolveAgentDir } from "./apply-profile.mjs";

const base = { packages: ["npm:base@1", { source: "npm:disabled@1", extensions: [] }], subagents: { agentOverrides: { fixer: { thinking: "medium", tools: ["edit"] } } } };
const profile = { packages: ["npm:pi-antigravity@0.18.0", "npm:@patrick-lindemann/pi-usage@0.5.3"], settings: { guard: { enabled: true } } };

test("preserves local packages, exact pins, resource filters, model and nested overrides", () => {
  const local = { packages: ["npm:pi-antigravity@0.17.0", { source: "npm:@patrick-lindemann/pi-usage", extensions: [] }, "npm:local-extra"], defaultModel: "local-model", subagents: { agentOverrides: { fixer: { thinking: "high" } } }, guard: { enabled: false } };
  const merged = reconcile(base, profile, local);
  const pinned = { source: "npm:@patrick-lindemann/pi-usage@0.5.3", extensions: [] };
  assert.deepEqual(merged.packages, [...base.packages, local.packages[0], pinned, "npm:local-extra"]);
  assert.equal(merged.defaultModel, "local-model");
  assert.equal(merged.subagents.agentOverrides.fixer.thinking, "high");
  assert.deepEqual(merged.subagents.agentOverrides.fixer.tools, ["edit"]);
  assert.equal(merged.guard.enabled, false);
  assert.deepEqual(reconcile(base, profile, merged), merged);
});
test("new installs receive managed defaults", () => {
  assert.deepEqual(reconcile(base, profile, {}).packages, [...base.packages, ...profile.packages]);
});
test("LSP keeps local overrides and avoids duplicate IDs", () => {
  const defaults = { version: 1, servers: [{ id: "csharp", enabled: true }, { id: "go", enabled: true }] };
  const local = { servers: [{ id: "csharp", enabled: false }, { id: "local", bin: "local" }] };
  assert.deepEqual(mergeLsp(defaults, local).servers, [local.servers[0], defaults.servers[1], local.servers[1]]);
});
test("LSP arguments point at the local agent directory with forward slashes", () => {
  const lsp = { servers: [{ id: "py", cwd: "{agentDir}", args: ["{agentDir}/lsp-runtime/a.js", "--stdio"] }] };
  const [server] = resolveAgentDir(lsp, "C:\\Users\\me\\.pi\\agent").servers;
  assert.equal(server.cwd, "C:/Users/me/.pi/agent");
  assert.deepEqual(server.args, ["C:/Users/me/.pi/agent/lsp-runtime/a.js", "--stdio"]);
});
