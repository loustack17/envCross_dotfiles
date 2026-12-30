import { type ExtensionAPI, getAgentDir } from "@earendil-works/pi-coding-agent";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { upgradeModels } from "./lib/model-versions.ts";

/** Moves the default model and each role's model to the newest version of the same family. */
export default function (pi: ExtensionAPI) {
  pi.on("session_start", (_event, ctx) => {
    const file = join(getAgentDir(), "settings.json");
    try {
      const settings = JSON.parse(readFileSync(file, "utf8"));
      const upgrades = upgradeModels(settings, ctx.modelRegistry.getAvailable());
      if (upgrades.length === 0) return;
      const temp = `${file}.${process.pid}.tmp`;
      writeFileSync(temp, JSON.stringify(settings, null, 2) + "\n", { mode: 0o600 });
      renameSync(temp, file);
      ctx.ui.notify(`Newer models from the next session: ${upgrades.join(", ")}`, "info");
    } catch (error) {
      ctx.ui.notify(`Could not check for newer models: ${(error as Error).message}`, "warning");
    }
  });
}
