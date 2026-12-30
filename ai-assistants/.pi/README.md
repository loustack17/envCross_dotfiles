# Pi CLI + PI-Desktop

Single source of truth for Pi-specific engineering instructions, six agent definitions and two MCP server selections. Shared Skills remain in ../SKILLS; Claude, Codex and OMP configurations are not changed.

## Setup

Close PI-Desktop and Pi sessions first. Requires Node.js 22.19+ and npm for the CLI installer.

- Windows: `nu install.nu --only pi --dry-run`, then `nu install.nu --only pi`. CLI goes to `D:\ProgramData\Pi` by default (`PI_CLI_INSTALL_DIR` overrides), or an existing Pi installation is left in place. Windows file links require Developer Mode or an elevated terminal. Restart the terminal.
- CachyOS: `bash install.sh --only-pi --dry-run`, then `bash install.sh --only-pi`. The CLI installs to `~/.local/bin/pi`; ensure this directory is on PATH.
- Use `--no-install` for linking only. Full installs do not add Pi unless explicitly selected, but link its settings when Pi is already on PATH.
- The installer links only version-controlled files/directories. It does not relocate or link the complete `~/.pi` directory. Auth, sessions, desktop data, local caches and other existing capabilities remain local. Existing nonempty agent directories or unrelated MCP definitions are retained with a warning; merge manually before linking. If an existing Pi settings file differs, the normal installer backup/transaction mechanism applies.

## Runtime

PI-Desktop reads `~/.pi/agent/AGENTS.md`, `~/.agents/subagents`, and `~/.agents/servers`. Pi CLI reads the same instructions, agents through `~/.pi/agent/agents`, its native MCP configuration and one minimal subagent extension. Both discover `~/.agents/skills`; no duplicate Skills are installed. The app's five native agents are shadowed by matching custom definitions, with Librarian added.

The CLI extension supports up to four tasks, parallel read-only work and sequential shell/write tasks with interactive confirmation; it deliberately disables child extensions/MCP/skill catalogs and does not support nested delegation. The read-only reviewer needs the parent to provide a diff and test evidence. BrowserPreview is app-only. The librarian uses the existing Moli CLI/skill documents; missing Moli is reported, not silently substituted. Tool grants are not an OS sandbox; a Bash-capable delegate can modify the system. Cancellation stops the Pi process but cannot guarantee termination of all shell descendants.

Model pins are omitted by default: both use the current configured model, with role-specific thinking levels. Set compatible provider/model pins only after checking the provider catalog in both hosts; credentials and provider setup are independent. Pi CLI requires its own login. If an existing OMP setup sets PI_CODING_AGENT_DIR, clear that override for Pi so it uses ~/.pi/agent; do not point Pi at OMP's configuration. No OMP-specific automatic security Hooks, LSP or Advisor are copied; engineering instructions and independent review replace unnecessary routine pipelines, but are not identical enforcement.

## Verify

1. Run `pi --version`, `pi mcp list` and `pi`; confirm the subagent tool and shared skills are loaded. Code Review Graph must already be on PATH. Use the existing Moli install target if Moli is missing.
2. Reopen PI-Desktop Settings: Instructions should show the engineering rules, Subagents should list six effective roles, and MCP should list Code Review Graph and Freehire (plus any existing local definitions). Disable individual redundant bundled skills through the app if desired; switches are app-local.
3. Delegate a focused read-only task in both hosts, then request parallel exploration and a bounded fix with real validation. Confirm shell/write approval behavior in CLI and Desktop's own permission settings. Review actual model usage before assuming token savings.
