import { homedir } from "node:os";
import { join } from "node:path";

// pi-lsp finds lsp.json through HOME, which Windows does not set outside Git Bash.
export default function () {
  process.env.PI_AGENT_DIR ??= join(homedir(), ".pi", "agent");
}
