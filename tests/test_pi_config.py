import json
import pathlib
import re
import shutil
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PI = ROOT / "ai-assistants" / ".pi"


class PiConfigTest(unittest.TestCase):
    def test_one_roster_for_both_hosts(self):
        expected = {
            "explorer": {"Read", "Glob", "Grep"},
            "code-reviewer": {"Read", "Glob", "Grep"},
            "librarian": {"Read", "Glob", "Grep", "Bash"},
            "test-runner": {"Read", "Glob", "Grep", "Bash"},
            "fixer": {"Read", "Glob", "Grep", "Edit", "Write", "Bash"},
            "ui-designer": {"Read", "Glob", "Grep", "BrowserPreview", "Edit", "Write", "Bash"},
        }
        paths = list((PI / "agent" / "agents").glob("*.md"))
        self.assertEqual({path.stem for path in paths}, set(expected))
        for path in paths:
            text = path.read_text(encoding="utf-8")
            front = text.split("---", 2)[1]
            self.assertRegex(front, rf"(?m)^name: {path.stem}$")
            self.assertRegex(front, r"(?m)^description: \S")
            match = re.search(r"(?m)^tools: \[([^\]]+)\]$", front)
            self.assertIsNotNone(match)
            self.assertEqual({tool.strip() for tool in match[1].split(",")}, expected[path.stem])
            self.assertNotRegex(front, r"(?m)^model:")

    def test_mcp_servers_match_without_credentials(self):
        cli = json.loads((PI / "agent" / "mcp.json").read_text(encoding="utf-8"))["mcpServers"]
        shared = {"code-review-graph", "freehire", "outlook"}
        self.assertTrue(shared <= set(cli))
        self.assertFalse(set(cli) - shared - {"radius"})
        if "radius" in cli:
            self.assertEqual(cli["radius"]["url"], "https://radius.pi.dev/mcp")
            self.assertEqual(cli["radius"]["auth"], {"provider": "radius"})
            self.assertNotIn("headers", cli["radius"])
        for name in shared:
            config = cli[name]
            app = json.loads((PI / "servers" / f"{name}.json").read_text(encoding="utf-8"))
            self.assertEqual(app["id"], name)
            for key in ("command", "args", "env", "url"):
                self.assertEqual(app.get(key), config.get(key))
            self.assertNotIn("headers", config)
            self.assertNotIn("headers", app)
            self.assertEqual(config["exposure"], "deferred")
        self.assertEqual(cli["outlook"]["command"], "node")
        start = (PI / "outlook-runtime" / "start.mjs").read_text(encoding="utf-8")
        self.assertIn('"--read-only"', start)
        self.assertIn('MS365_MCP_ALLOWED_SCOPES: "User.Read Mail.Read Calendars.Read"', start)
        self.assertIn("process.chdir(import.meta.dirname)", start)

    def test_global_instructions_are_shared(self):
        self.assertFalse((PI / "agent" / "AGENTS.md").exists())
        self.assertTrue((PI.parent / "AGENTS.md").is_file())
        windows = (ROOT / "install.nu").read_text(encoding="utf-8")
        linux = (ROOT / "install.sh").read_text(encoding="utf-8")
        self.assertIn('{src: $shared_agents, dest: ($pi_home | path join "AGENTS.md")', windows)
        self.assertIn('create_file_link "$shared_agents" "$pi_home/AGENTS.md"', linux)

    def test_packages_are_pinned_and_nonduplicated(self):
        settings = json.loads((PI / "agent" / "settings.json").read_text(encoding="utf-8"))
        sources = {
            entry if isinstance(entry, str) else entry["source"]: entry
            for entry in settings["packages"]
        }
        self.assertEqual(len(sources), len(settings["packages"]))
        self.assertEqual(set(sources), {
            "npm:pi-mcp-adapter@7.0.1",
            "npm:modern-web-guidance@1.0.5",
            "npm:pi-sleep-agent@0.8.31",
            "npm:pi-subagents@0.91.0",
            "npm:@earendil-works/pi-voice@0.2.0",
        })
        self.assertIn("-builtin:mcp", settings["extensions"])
        self.assertEqual(sources["npm:pi-sleep-agent@0.8.31"]["extensions"], [])
        self.assertEqual(sources["npm:pi-sleep-agent@0.8.31"]["skills"], [])
        self.assertEqual(sources["npm:pi-subagents@0.91.0"]["prompts"], [])
        self.assertEqual(sources["npm:pi-subagents@0.91.0"]["skills"], [])
        self.assertFalse((PI / "agent" / "extensions" / "environments-subagent.ts").exists())

    def test_guard_has_no_broad_allows(self):
        profile = json.loads((PI / "engineering-profile.json").read_text(encoding="utf-8"))
        guard = profile["settings"]["guard"]
        # Custom matchers replace pi-guard's own, and a gateway call without "tool" skips an mcp matcher.
        self.assertNotIn("matchers", guard)
        self.assertEqual(guard["rules"]["mcp"], "ask")
        self.assertNotIn("bash", guard["rules"])
        for tool in ("edit", "write"):
            # Case-insensitive, because .PI is the same folder on Windows. Pi settings, project overrides and the guard's own code all live under .pi.
            self.assertEqual(list(guard["rules"][tool].items())[-1], ("**/.[pP][iI]/**", "ask"))
        for server in profile["lsp"]["servers"]:
            self.assertEqual(server["cwd"], "{agentDir}")

    def test_guard_review_and_memory_extensions_are_installed(self):
        parent = (PI / "agent" / "extensions" / "guard-subagents.ts").read_text(encoding="utf-8")
        self.assertIn("registerRequiredChildExtensions", parent)
        self.assertIn("requireForAllRunners: true", parent)
        linux = (ROOT / "install.sh").read_text(encoding="utf-8")
        windows = (ROOT / "install.nu").read_text(encoding="utf-8")
        # desktop.ts is loaded by PI-Desktop from this folder, not linked into the CLI.
        names = {path.stem for path in (PI / "agent" / "extensions").glob("*.ts")} - {"desktop"}
        self.assertEqual(set(re.search(r"for pi_extension in ([^;]+);", linux)[1].split()), names)
        self.assertEqual(set(re.search(r"let pi_extensions = \[([^\]]+)\]", windows)[1].replace('"', "").replace(".ts", "").split()), names)
        for name in ("lib", "subagent/child-guard.ts"):
            self.assertTrue((PI / "agent" / "extensions" / name).exists())
            self.assertIn(f"$pi_agent/extensions/{name}", linux)
            self.assertIn(" ".join(f'"{part}"' for part in ("extensions", *name.split("/"))), windows)

    def test_child_and_desktop_load_the_secret_guard(self):
        extensions = PI / "agent" / "extensions"
        self.assertIn("guardSecrets(asksInParent)", (extensions / "subagent" / "child-guard.ts").read_text(encoding="utf-8"))
        manifest = json.loads((extensions / "manifest.json").read_text(encoding="utf-8"))
        # Desktop refuses to load a plugin without these.
        self.assertIsInstance(manifest["schemaVersion"], int)
        self.assertTrue(all(manifest[key] for key in ("id", "name", "version", "main")))
        self.assertEqual(manifest["permissions"], ["agent.extension"])
        for entry in (manifest["main"], *manifest["contributes"]["agentExtensions"]):
            self.assertTrue((extensions / entry).is_file())

    def test_extension_behaviour(self):
        node = shutil.which("node")
        version = subprocess.run([node, "--version"], capture_output=True, text=True).stdout if node else "v0.0"
        if tuple(map(int, version.strip().lstrip("v").split(".")[:2])) < (22, 18):
            self.skipTest("Node 22.18 or later is needed to run TypeScript directly")
        tests = sorted(str(path) for path in PI.glob("*.test.mjs"))
        result = subprocess.run([node, "--test", *tests], capture_output=True, text=True, encoding="utf-8", timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_skill_filters_are_scoped_to_synced_copies(self):
        settings = json.loads((PI / "agent" / "settings.json").read_text(encoding="utf-8"))
        self.assertIn("!skills/synced/**/pdf/SKILL.md", settings["skills"])
        for skill_filter in settings["skills"]:
            self.assertRegex(skill_filter, r"^!skills/synced/\*\*/[a-z-]+/SKILL\.md$")
        self.assertTrue((PI.parent / "SKILLS" / "pdf" / "SKILL.md").is_file())

    def test_cli_overrides_translate_the_shared_agent_roster(self):
        settings = json.loads((PI / "agent" / "settings.json").read_text(encoding="utf-8"))
        subagents = settings["subagents"]
        self.assertTrue(subagents["disableBuiltins"])
        self.assertTrue(subagents["defaultInheritGlobalContext"])
        overrides = subagents["agentOverrides"]
        tool_map = {
            "Read": {"read"}, "Glob": {"find", "ls"}, "Grep": {"grep"},
            "Bash": {"bash"}, "Edit": {"edit"}, "Write": {"write"}, "BrowserPreview": set(),
        }
        roles = list((PI / "agent" / "agents").glob("*.md"))
        self.assertEqual(set(overrides), {path.stem for path in roles})
        for path in roles:
            front = path.read_text(encoding="utf-8").split("---", 2)[1]
            desktop_tools = re.search(r"(?m)^tools: \[([^\]]+)\]$", front)[1]
            expected = set().union(*(tool_map[tool.strip()] for tool in desktop_tools.split(",")))
            override = overrides[path.stem]
            self.assertEqual(set(override["tools"]), expected)
            self.assertEqual(override["thinking"], re.search(r"(?m)^thinkingLevel: (\w+)$", front)[1])
            self.assertTrue(override["inheritProjectContext"])
            self.assertFalse(override["allowNestedSubagents"])
            self.assertEqual(override["extensions"], [])
            self.assertNotIn("model", override)
        # Search and test runs use a small model, code changes a middle one, reviews the strongest.
        tiers = {
            "openai-codex": ("luna", "terra", "sol"),
            "anthropic": ("haiku", "sonnet", "opus"),
        }
        by_provider = settings["subagents"]["agentOverridesByProvider"]
        self.assertEqual(set(by_provider), set(tiers))
        for provider, families in tiers.items():
            self.assertEqual(set(by_provider[provider]), set(overrides))
            for role, family in zip(("explorer", "fixer", "code-reviewer"), families):
                model = by_provider[provider][role]["model"]
                self.assertTrue(model.startswith(f"{provider}/"))
                self.assertIn(family, model)
        path = PI / "agent" / "extensions" / "subagent" / "config.json"
        config = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(config["parallel"], {"maxTasks": 4, "concurrency": 4})
        self.assertEqual(config["globalConcurrencyLimit"], 4)
        self.assertEqual(config["maxSubagentDepth"], 1)
        windows = (ROOT / "install.nu").read_text(encoding="utf-8")
        linux = (ROOT / "install.sh").read_text(encoding="utf-8")
        self.assertIn('path join "extensions" "subagent" "config.json"', windows)
        self.assertIn('"$pi_agent/extensions/subagent/config.json"', linux)
        self.assertNotIn("environments-subagent.ts", windows)
        self.assertNotIn("environments-subagent.ts", linux)


if __name__ == "__main__":
    unittest.main()
