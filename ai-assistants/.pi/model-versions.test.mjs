import test from "node:test";
import assert from "node:assert/strict";
import { newestOfFamily, upgradeModels } from "./agent/extensions/lib/model-versions.ts";

const models = provider => ids => ids.map(id => ({ provider, id }));
const codex = models("openai-codex")(["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol", "gpt-6.9-sol", "gpt-6.10-sol", "gpt-6.11-astra", "gpt-7-sol-mini"]);
const claude = models("anthropic")(["claude-haiku-4-5-20251001", "claude-haiku-5-5", "claude-sonnet-5", "claude-sonnet-5-6", "claude-opus-6"]);

test("a model moves to the newest version of its own family only", () => {
  assert.equal(newestOfFamily("openai-codex", "gpt-6.2-sol", codex), "gpt-6.10-sol");
  assert.equal(newestOfFamily("openai-codex", "gpt-6-luna", codex), "gpt-6-luna");
  assert.equal(newestOfFamily("anthropic", "claude-haiku-4-5", claude), "claude-haiku-5-5");
  assert.equal(newestOfFamily("anthropic", "claude-sonnet-5", claude), "claude-sonnet-5-6");
  assert.equal(newestOfFamily("openrouter", "gpt-6.2-sol", codex), "gpt-6.2-sol");
  assert.equal(newestOfFamily("local", "my-model", codex), "my-model");
});
test("the default model and every role are upgraded, other settings stay", () => {
  const settings = {
    defaultProvider: "openai-codex", defaultModel: "gpt-6.2-sol", theme: "dark",
    enabledModels: ["openai-codex/gpt-6.2-sol", "openai-codex/gpt-6.10-sol", "openrouter/z-ai/glm-5.3:free"],
    subagents: { agentOverridesByProvider: { anthropic: { "code-reviewer": { model: "anthropic/claude-opus-5-6", thinking: "high" }, explorer: { thinking: "low" } } } },
  };
  assert.deepEqual(upgradeModels(settings, [...codex, ...claude]), ["gpt-6.2-sol → gpt-6.10-sol", "claude-opus-5-6 → claude-opus-6"]);
  assert.equal(settings.theme, "dark");
  assert.deepEqual(settings.enabledModels, ["openai-codex/gpt-6.10-sol", "openrouter/z-ai/glm-5.3:free"]);
  assert.deepEqual(settings.subagents.agentOverridesByProvider.anthropic["code-reviewer"], { model: "anthropic/claude-opus-6", thinking: "high" });
  assert.deepEqual(upgradeModels(settings, [...codex, ...claude]), []);
  assert.deepEqual(upgradeModels({}, codex), []);
});
