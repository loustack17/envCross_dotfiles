// Start a language server and rewrite the file URIs it sends from file:///c%3A/ to file:///C:/.
// pi-lsp compares paths exactly, so on Windows it drops diagnostics sent with the first form.
import { spawn } from "node:child_process";

const [server, ...args] = process.argv.slice(2);
const child = spawn(process.execPath, [server, ...args], { stdio: ["pipe", "pipe", "inherit"] });
process.stdin.pipe(child.stdin);
child.stdin.on("error", () => {});
child.on("exit", code => { process.exitCode = code ?? 1; process.stdin.destroy(); });

const separator = "\r\n\r\n";
let buffer = Buffer.alloc(0);
child.stdout.on("data", chunk => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf(separator);
    if (headerEnd < 0) return;
    const length = Number(/content-length: *(\d+)/i.exec(buffer.toString("ascii", 0, headerEnd))?.[1]);
    const start = headerEnd + separator.length;
    if (buffer.length < start + length) return;
    const body = Buffer.from(buffer.toString("utf8", start, start + length)
      .replace(/file:\/\/\/([a-z])(?::|%3A)/gi, (_match, drive) => `file:///${drive.toUpperCase()}:`));
    process.stdout.write(`Content-Length: ${body.length}${separator}`);
    process.stdout.write(body);
    buffer = buffer.subarray(start + length);
  }
});
