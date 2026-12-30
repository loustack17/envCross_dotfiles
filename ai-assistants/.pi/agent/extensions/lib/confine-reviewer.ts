import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { isSecretFile } from "./secret-files.ts";

/** The only extension of the commit review process. Fixed here because pi-guard also reads rules from the reviewed project. */
export default function (pi: ExtensionAPI) {
  pi.on("tool_call", (event, ctx) => {
    const input = event.input as { path?: string; glob?: string };
    try {
      // The native form returns the real file name, not a Windows alias such as "key.pem." or a short name.
      const target = realpathSync.native(resolve(ctx.cwd, input.path ?? "."));
      const inside = relative(realpathSync.native(ctx.cwd), target);
      if (inside.startsWith("..") || isAbsolute(inside)) return { block: true, reason: "Only files of the reviewed repository can be read." };
      if (isSecretFile(basename(target))) return { block: true, reason: "Secret files cannot be read." };
      // Pi expands "~", "@" and "file:" itself, so make it open the path that was checked.
      input.path = target;
      if (event.toolName !== "grep" || statSync(target).isFile()) return;
      const extension = /^(?:\*\*\/)?\*\.([a-z0-9]+)$/i.exec(input.glob ?? "")?.[1];
      if (!extension || /^(env|pem|key|json)$/i.test(extension)) return { block: true, reason: "To search a folder, set glob to one source file type, such as *.ts." };
      input.glob = `**/[!.]*.${extension}`;
    } catch (error) {
      return { block: true, reason: (error as Error).message };
    }
  });
}
