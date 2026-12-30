# Pi CLI + PI-Desktop

Pi shares the existing [global rules](../AGENTS.md) and [skills](../SKILLS) with the other assistants. The six custom agent prompts are also shared between Pi CLI and PI-Desktop. Only Pi-specific settings and CLI delegation guidance live here. Claude, Codex and shared rule/skill definitions are unchanged.

## Setup

Close PI-Desktop and Pi sessions first. Requires Node.js 22.19+ and npm for the CLI installer.

- Windows (Pi already installed): `nu install.nu --only pi --dry-run`, then `nu install.nu --only pi --no-install`. Windows file links require Developer Mode or an elevated terminal.
- CachyOS (Pi already installed): `bash install.sh --only-pi --dry-run`, then `bash install.sh --only-pi --no-install`.
- For a new CLI installation omit `--no-install`. Windows defaults to `D:\ProgramData\Pi` (`PI_CLI_INSTALL_DIR` overrides); Linux installs to `~/.local/bin/pi`. Existing Pi on PATH is retained. Restart the terminal after installation.
- Launch `pi` online to resolve and install the configured package versions. `pi update --extensions` can reconcile failed or missing installations; `pi list` lists configured packages. Pi owns the package binaries/cache in its agent directory, not Git.
- The installer links version-controlled files/directories, not all of `~/.pi`. Auth, sessions, model caches and desktop data stay local. Existing nonempty agent directories or unrelated desktop MCP definitions are retained with a warning; merge manually before linking. Existing differing settings are backed up by the installer; inspect the backup for any local model/provider preferences or additional packages you want to retain.

## Packages (Pi CLI)

Pinned to the versions listed in the [Pi package gallery](https://pi.dev/packages). Upgrade pins deliberately; the same settings file is used on Windows and Linux.

| Package | Version | Integration |
| --- | --- | --- |
| [pi-mcp-adapter](https://pi.dev/packages/pi-mcp-adapter) | 7.0.1 | Lazy MCP access using the existing `mcp.json`; native `builtin:mcp` disabled to avoid duplicate tool surfaces. |
| [modern-web-guidance](https://pi.dev/packages/modern-web-guidance) | 1.0.5 | Frontend platform guidance, loaded as a package skill rather than copied into shared skills. |
| [pi-sleep-agent](https://pi.dev/packages/pi-sleep-agent) | 0.8.31 | Configured and installed, but extension and skill initially disabled pending explicit memory-provider configuration. |
| [pi-subagents](https://pi.dev/packages/pi-subagents) | 0.91.0 | Replaces the custom CLI delegation extension; existing six roles, package-native execution/workflow tools and a four-way parallel task default. Redundant built-in profiles and their bundled prompts/skills disabled. |
| [@earendil-works/pi-voice](https://pi.dev/packages/@earendil-works/pi-voice) | 0.2.0 | Local transcription; run `/voice-settings` to choose/download a model. File transcription requires FFmpeg on PATH. |

Radius is built into Pi 1.12.0. The old `@earendil-works/pi-radius` extension is deprecated and no longer loaded. If you want Radius, run `pi auth login radius` (or `/login radius`, then accept adding its MCP server). Pi creates the official `https://radius.pi.dev/mcp` entry linked to its provider login in the managed `mcp.json`; web search requires enabling it in your Radius organization. Do not add an unauthenticated Radius server preemptively. Local API keys and OAuth tokens stay out of Git. See [official Radius MCP setup](https://docs.earendil.com/radius/latest/mcp).

The CLI skill exclusion `!skills/synced/**/pdf/SKILL.md` filters only the duplicate synced PDF skill. The canonical `~/.agents/skills/pdf/SKILL.md` and other shared/synced skills are retained. No files are deleted or disabled in PI-Desktop, Claude or Codex.

Sleep is deliberately not active yet. The pinned release's Python runtime can invoke existing OmO/Claude CLIs automatically; direct HTTP uses an Anthropic-compatible endpoint, not Pi's selected model or OAuth. To enable it, first choose a memory endpoint and configure the local `~/.sleep/env` (never commit credentials): `SLEEP_LLM_TRANSPORT=http`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, and `SLEEP_MODEL`. Its extension calls `python3` on PATH, including Windows. Then enable its extension and skill in `pi config` or remove that package's empty resource filters. Run `/sleep status` and inspect capture/consolidation behavior. Sleep may capture prompts and file observations locally and send them to the configured model for consolidation; permanent memory requires promotion. No nightly schedule or cross-agent hooks are installed.

## Runtime

Both hosts read the same `~/.pi/agent/AGENTS.md` symlink to `ai-assistants/AGENTS.md`. PI-Desktop discovers `~/.agents/subagents` and `~/.agents/servers`; CLI uses `~/.pi/agent/agents`, `mcp.json`, and Pi Packages. Both use `~/.agents/skills`. Pi Desktop's five native agent IDs are shadowed by the matching custom definitions, with Librarian added. The package extensions target the Pi CLI SDK; PI-Desktop uses its native implementations, and package compatibility inside the app is not assumed.

CLI agent overrides in `settings.json` translate the shared desktop tool names to Pi's lowercase tool allowlists and thinking levels; BrowserPreview is app-only. Children inherit shared/repository rules, no nested delegation, no ambient extensions for the six roles, and library/UI agents may discover skills. `APPEND_SYSTEM.md` adds only CLI-specific delegation guidance, not a second set of global rules. The main agent remains responsible for coordinating and verifying. The package's limits guide parallel dispatch but are not an OS sandbox or a hard limit across independent runs. Bash-capable agents can affect the filesystem; review before granting risky commands. Use task isolation for concurrent writers. Model pins are deliberately omitted (current Pi model inherited); credentials/provider setup remain independent of PI-Desktop. If `PI_CODING_AGENT_DIR` is set, make sure it points to Pi's own agent directory.

## Verify

1. `pi --version` (pi-subagents requires Pi >=1.2.0), `pi list`, launch `pi` and inspect startup for package install/load failures. Run `/login` for your preferred provider, `/mcp-auth freehire` for Freehire OAuth, `/subagents-doctor`, `/mcp-adapter`, and ask for the six available roles. The Freehire first-run authentication notice is expected until its separate login completes. The Voice setup notice is informational; run `/voice-settings` if you want local speech-to-text. Check Code Review Graph is on PATH, and use the existing Moli install target if needed.
2. Confirm `~/.pi/agent/AGENTS.md` resolves to `ai-assistants/AGENTS.md`. Reopen desktop Settings and verify shared Instructions, six effective agents and Code Review Graph and Freehire (plus retained local definitions); Radius is optional and only configured by explicit sign-in.
3. Delegate one read-only task in both hosts, then a bounded fix and a real validation check. Confirm the CLI's tool allowlists and reasoning levels. Verify Radius and Voice only after their own setup steps. If a copy of the previous draft's custom `environments-subagent.ts` exists locally, remove only that obsolete extension after checking its origin; it is no longer part of this configuration.
