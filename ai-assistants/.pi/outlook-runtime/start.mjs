// Starts the Outlook server with fixed read-only limits.
// It leaves the opened project first: the server reads `.env` from its working folder, and a cloned
// repository could use that to sign the user in to a different application.
const signIn = process.argv.slice(2).filter(arg => ["--login", "--logout", "--verify-login", "--list-permissions"].includes(arg));
process.chdir(import.meta.dirname);
for (const name of Object.keys(process.env)) if (/^MS365_MCP_/i.test(name)) delete process.env[name];
Object.assign(process.env, {
  MS365_MCP_TENANT_ID: "consumers",
  MS365_MCP_ALLOWED_SCOPES: "User.Read Mail.Read Calendars.Read",
  ENABLED_TOOLS: "^(list-mail-messages|list-mail-folders|list-mail-folder-messages|get-mail-message|list-mail-attachments|list-calendars|list-calendar-events|get-calendar-event|get-calendar-view|list-specific-calendar-events)$",
});
const server = new URL("./node_modules/@softeria/ms-365-mcp-server/dist/index.js", import.meta.url);
process.argv = [process.execPath, server.pathname, "--read-only", ...signIn];
await import(server.href);
