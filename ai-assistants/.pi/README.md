# Pi CLI + PI-Desktop

Pi shares the existing [global rules](../AGENTS.md) and [skills](../SKILLS) with the other assistants. The six custom agent prompts are also shared between Pi CLI and PI-Desktop. Only Pi-specific settings and CLI delegation guidance live here. Claude, Codex and shared rule/skill definitions are unchanged.

## Setup

Close PI-Desktop and Pi sessions first. Requires Node.js 22.19+ and npm for the CLI installer.

- Windows (Pi already installed): `nu install.nu --only pi --dry-run`, then `nu install.nu --only pi --no-install`. Windows file links require Developer Mode or an elevated terminal.
- CachyOS (Pi already installed): `bash install.sh --only-pi --dry-run`, then `bash install.sh --only-pi --no-install`.
- For a new CLI installation omit `--no-install`. Windows defaults to `D:\ProgramData\Pi` (`PI_CLI_INSTALL_DIR` overrides); Linux installs to `~/.local/bin/pi`. Existing Pi on PATH is retained. Restart the terminal after installation.
- Launch `pi` online to resolve and install the configured package versions. `pi update --extensions` can reconcile failed or missing installations; `pi list` lists configured packages. Pi owns the package binaries/cache in its agent directory, not Git.
- The installer links version-controlled static files/directories, not all of `~/.pi`. Auth, sessions, model caches and desktop data stay local. Existing nonempty agent directories or unrelated desktop MCP definitions are retained with a warning. Runtime `settings.json`, `usage.json` and `lsp.json` are generated from the tracked template and `engineering-profile.json`, preserving existing local values and package sources by name. The old settings symlink is replaced without modifying its destination; original contents are backed up in `~/.pi/agent/envcross-backups`. This avoids future `pi install` or model-selection writes dirtying the Git template. Old local changes to the tracked template remain untouched; inspect them separately after migration. On Windows, close Pi and double-click `Apply-Pi-Profile.cmd` at the repository root after updating the repo (Developer Mode/elevation may be needed for static links).

## Packages (Pi CLI)

Pinned defaults from the [Pi package gallery](https://pi.dev/packages). Existing user-selected versions and resource filters take precedence; new installs use the same defaults on Windows and Linux. The package profile does not read or export credentials.

| Package | Version | Integration |
| --- | --- | --- |
| [pi-mcp-adapter](https://pi.dev/packages/pi-mcp-adapter) | 7.0.1 | Lazy MCP access using the existing `mcp.json`; native `builtin:mcp` disabled to avoid duplicate tool surfaces. |
| [modern-web-guidance](https://pi.dev/packages/modern-web-guidance) | 1.0.5 | Frontend platform guidance, loaded as a package skill rather than copied into shared skills. |
| [pi-sleep-agent](https://pi.dev/packages/pi-sleep-agent) | 0.8.31 | Configured and installed, but extension and skill initially disabled pending explicit memory-provider configuration. |
| [pi-subagents](https://pi.dev/packages/pi-subagents) | 0.91.0 | Replaces the custom CLI delegation extension; existing six roles, package-native execution/workflow tools and a four-way parallel task default. Redundant built-in profiles and their bundled prompts/skills disabled. |
| [@earendil-works/pi-voice](https://pi.dev/packages/@earendil-works/pi-voice) | 0.2.0 | Local transcription; run `/voice-settings` to choose/download a model. File transcription requires FFmpeg on PATH. |
| [pi-antigravity](https://pi.dev/packages/pi-antigravity) | 0.18.0 | Uses official `agy acp`; requires the CLI and its login. No automatic permission approval enabled. |
| [@patrick-lindemann/pi-usage](https://pi.dev/packages/@patrick-lindemann/pi-usage) | 0.5.3 | `/usage`, active-provider five-hour/weekly quotas when exposed, five-minute background refresh. No second footer extension. |
| [pi-context-view](https://pi.dev/packages/pi-context-view) | 0.11.1 | Shows what fills the context: base prompt, tool definitions and extension injections. |
| [pi-lsp](https://pi.dev/packages/pi-lsp) | 0.1.9 | Definitions, references, hover, symbols and edit diagnostics for C#, Go, Python and JS/TS. `install-runtimes.mjs` installs pinned servers; it needs the .NET 10 SDK, Go and npm, and skips a language whose tool is missing. |
| [pi-guard](https://pi.dev/packages/pi-guard) | 1.6.0 | Main CLI tool approvals, standard editing allowed except sensitive paths; other commands, including builds and tests, retain package defaults. Do not allow `npm test` or similar here: pi-guard also matches the words when others sit between them, as in `npm install x test`. The `mcp` gateway asks because it can also install and connect servers. Without a UI (`pi -p`), anything that asks is blocked. `guard-subagents.ts` loads it in every CLI subagent and shows their questions in the main session; a background (`async: true`) subagent has no UI, so its commands that ask are blocked. If the guard cannot load, delegation stops. If the opened project has its own `guard` rules in `.pi/settings.json`, every tool is disabled, because pi-guard would apply them without asking. Not a sandbox, and native AGY tools and PI-Desktop's own approvals are not covered. |

Radius is built into Pi 1.12.0. The old `@earendil-works/pi-radius` extension is deprecated and no longer loaded. If you want Radius, run `pi auth login radius` (or `/login radius`, then accept adding its MCP server). Pi creates the official `https://radius.pi.dev/mcp` entry linked to its provider login in the managed `mcp.json`; web search requires enabling it in your Radius organization. Do not add an unauthenticated Radius server preemptively. Local API keys and OAuth tokens stay out of Git. See [official Radius MCP setup](https://docs.earendil.com/radius/latest/mcp).

The CLI skill exclusions filter only synced copies: the duplicate PDF skill, and nine skills that need tools of the Claude apps (browser and computer control, phone widgets, Claude Docs, Google Workspace connectors, the morning brief and memory import). The canonical `~/.agents/skills/pdf/SKILL.md` and other shared/synced skills are retained. No files are deleted or disabled in PI-Desktop, Claude or Codex.

Sleep is deliberately not active yet. The pinned release's Python runtime can invoke existing OmO/Claude CLIs automatically; direct HTTP uses an Anthropic-compatible endpoint, not Pi's selected model or OAuth. To enable it, first choose a memory endpoint and configure the local `~/.sleep/env` (never commit credentials): `SLEEP_LLM_TRANSPORT=http`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, and `SLEEP_MODEL`. Its extension calls `python3` on PATH, including Windows. Then enable its extension and skill in `pi config` or remove that package's empty resource filters. Run `/sleep status` and inspect capture/consolidation behavior. Sleep may capture prompts and file observations locally and send them to the configured model for consolidation; permanent memory requires promotion. No nightly schedule or cross-agent hooks are installed.

## Runtime

Both hosts read the same `~/.pi/agent/AGENTS.md` symlink to `ai-assistants/AGENTS.md`. PI-Desktop discovers `~/.agents/subagents` and `~/.agents/servers`; CLI uses `~/.pi/agent/agents`, `mcp.json`, and Pi Packages. Both use `~/.agents/skills`. Pi Desktop's five native agent IDs are shadowed by the matching custom definitions, with Librarian added. The package extensions target the Pi CLI SDK; PI-Desktop uses its native implementations, and package compatibility inside the app is not assumed.

CLI agent overrides in `settings.json` translate the shared desktop tool names to Pi's lowercase tool allowlists and thinking levels; BrowserPreview is app-only. Children inherit shared/repository rules, no nested delegation, no ambient extensions for the six roles, and library/UI agents may discover skills. `APPEND_SYSTEM.md` holds the user's working habits and delegation guidance for both hosts, not a second set of global rules. This repository is public: keep personal and project-specific preferences in the project memory instead. The main agent remains responsible for coordinating and verifying. The package's limits guide parallel dispatch but are not an OS sandbox or a hard limit across independent runs. Bash-capable agents can affect the filesystem; review before granting risky commands. Use task isolation for concurrent writers. The shared agent files name no model. `agentOverridesByProvider` in `settings.json` gives each role one that fits the main model's provider; with any other provider the roles inherit the main model. `latest-models.ts` moves these, the default model and `enabledModels` to the newest version of the same family (sol to sol, haiku to haiku) at the start of a session, for the next one. Credentials/provider setup remain independent of PI-Desktop. If `PI_CODING_AGENT_DIR` is set, make sure it points to Pi's own agent directory.

`shared-memory.ts` adds the index of `~/.claude/projects/<project>/memory` to the prompt, so Pi and Claude Code learn from the same files. Worktrees use the memory of the main checkout. The files stay local, but the index is sent to whichever model provider the session uses.

`safe-program-lookup.ts` stops Windows from running a program such as `git.exe` out of the opened repository. Pi itself starts before it loads.

Files directly in `agent/extensions` are extensions; `agent/extensions/lib` holds the modules they share. `lib/secret-files.ts` has the only list of secret file names, and `lib/secret-values.ts` finds and removes their values.

`secret-guard.ts` protects secrets from shell commands, in the main CLI session and in every CLI subagent. pi-guard allows `cat` and `grep` on any file, so a command that names a secret file (`.env*`, keys, `auth.json`) asks first and is blocked without a UI. Values from the project's `.env*` files, Pi's saved sign-ins and secret-looking environment variables are also removed from every tool result, including their JSON, URL, Base64 and hex forms. Short values made only of letters, such as the password `postgres`, are not removed, because that would garble normal files. The agent cannot write the `[secret removed]` marker over a hidden value. It is a guardrail: a program the agent runs can still send a secret over the network, and commands that need no approval can change its form (`grep -r KEY . | rev`). [Pi's security guide](https://pi.dev/docs/security) names a container or VM as the real boundary; on Windows that means WSL. Keep production secrets out of project folders.

`watch-pr.ts` adds the read-only `watch_pr` tool: it waits, using the signed-in `gh`, until a pull request has failed checks, a conflict, a review or a comment, and returns the end of the failed log. The agent then fixes and tests; `git push` still asks, and it never merges. It watches only while a session is waiting on it.

`agent/extensions` is also a PI-Desktop plugin (`manifest.json`, entry `desktop.ts`), so Desktop runs the same memory, secret, commit review, graph and PR code. Load it once as a local plugin folder and approve `agent.extension`; do not use **Import pi extension**, which makes a copy that goes stale. Desktop differs: it does not run extensions inside its own subagents, so the plugin only allows a `Task` with a write `scope`, which makes Desktop withhold the shell, plugin and MCP tools from that subagent (the main conversation, or a Session Orchestrator worker, runs commands instead); it ignores a handler that fails or takes over 30 seconds, and it reviews with the CLI's default model.

Mail and calendars use MCP servers, not Pi extensions: an extension runs inside Pi with all of its rights, while a server is a separate process and every call needs approval. The Claude and Codex connectors belong to those accounts and cannot be used from Pi.

Outlook (both hosts) uses [Softeria's server](https://github.com/softeria/ms-365-mcp-server), pinned and limited to ten read tools and the `Mail.Read` and `Calendars.Read` permissions; it cannot send or change anything. It is installed from a lock file in `~/.pi/agent/outlook-runtime`; `start.mjs` there fixes the limits and leaves the opened project, because the server would read that project's `.env`. Sign in once in your own terminal with `node ~/.pi/agent/outlook-runtime/start.mjs --login`; the token cache is encrypted in `%APPDATA%\ms-365-mcp-server`, with its key in the same folder, so protect that folder like a password.

Gmail and Google Calendar work in the CLI only. [Google's servers](https://developers.google.com/workspace/guides/configure-mcp-servers) need your own OAuth client, and PI-Desktop only supports servers that register one by themselves. Keep this in the private `~/.config/mcp/mcp.json`, never in this repository (`clientSecret` may be `!command` to read it from a password manager), then run `/mcp-auth gmail` and `/mcp-auth google-calendar`:

```json
{
  "mcpServers": {
    "gmail": {
      "url": "https://gmailmcp.googleapis.com/mcp/v1",
      "auth": "oauth",
      "exposure": "deferred",
      "oauth": {
        "clientId": "<client id>",
        "clientSecret": "<client secret>",
        "redirectUri": "http://localhost:3118/callback",
        "scope": "https://www.googleapis.com/auth/gmail.readonly",
        "authorizationParams": { "access_type": "offline", "prompt": "consent" }
      }
    },
    "google-calendar": {
      "url": "https://calendarmcp.googleapis.com/mcp/v1",
      "auth": "oauth",
      "exposure": "deferred",
      "oauth": {
        "clientId": "<client id>",
        "clientSecret": "<client secret>",
        "redirectUri": "http://localhost:3118/callback",
        "scope": "https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.events.freebusy",
        "authorizationParams": { "access_type": "offline", "prompt": "consent" }
      }
    }
  }
}
```

GitHub needs no server: the agent uses the signed-in `gh`.

`security-review.ts` starts a read-only Pi review with the session's model after each new commit, in the background, and reports only findings. This costs tokens per commit. Lock files and secret files are left out, and the reviewer cannot read secret files or anything outside the working folder; these limits are fixed in the extension, so a project's own Pi settings cannot loosen them. It also shows the edit warnings of Claude Code's `security-guidance` plugin when that plugin is installed. Commits made outside the session's repository, or with a diff over 300,000 characters, are reported as not reviewed.

The lightweight `graph-update.ts` hook coalesces successful direct edits and synchronous `subagent` work at `agent_end`, runs `code-review-graph update --skip-flows` only in checkouts with an existing `.code-review-graph` directory, and does not launch a model. It cannot observe arbitrary shell writes, all background children or separate Desktop/AGY native tools. For these, run the graph update explicitly before relying on results. The package settings apply to CLI only; Desktop uses its own runtime.

## Verify

1. `pi --version` (pi-subagents requires Pi >=1.2.0), `pi list`, launch `pi` and inspect startup for package install/load failures. Run `/login` for your preferred provider, `/mcp-auth freehire` for Freehire OAuth, `/subagents-doctor`, `/mcp-adapter`, and ask for the six available roles. The Freehire first-run authentication notice is expected until its separate login completes. The Voice setup notice is informational; run `/voice-settings` if you want local speech-to-text. Check Code Review Graph is on PATH, and use the existing Moli install target if needed.
2. Confirm `~/.pi/agent/AGENTS.md` resolves to `ai-assistants/AGENTS.md`. Reopen desktop Settings and verify shared Instructions, six effective agents and Code Review Graph and Freehire (plus retained local definitions); Radius is optional and only configured by explicit sign-in.
3. Delegate one read-only task in both hosts, then a bounded fix and a real validation check. Confirm the CLI's tool allowlists and reasoning levels. Verify Radius and Voice only after their own setup steps. If a copy of the previous draft's custom `environments-subagent.ts` exists locally, remove only that obsolete extension after checking its origin; it is no longer part of this configuration.

4. CLI: `/usage` with Codex OAuth and Antigravity CLI login, `/antigravity.doctor`, `/guard list`, and ask for an `lsp_definition` on a real symbol. If a language server is missing, run `node ai-assistants/.pi/install-runtimes.mjs`; `csharp-ls` and `gopls` must be on PATH. No Browser Use, additional scheduler, or independent always-on watchdog is added.
5. Desktop: Session Orchestrator worker sessions without an explicit model use the app's default model, not the main session's. To choose another model per worker, turn on "Available for AI delegation" for it under Settings, Models.
6. In Desktop, ask for `cat .env`: it must be blocked. If it is not, the plugin above is not loaded; `APPEND_SYSTEM.md` then makes the agent load the memory and review commits itself, which depends on the model following the instruction.
