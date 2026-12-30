import json
import pathlib
import re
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
        shared = {"code-review-graph", "freehire"}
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

    def test_guard_matchers_keep_the_package_defaults(self):
        # pi-guard replaces its default matchers with these; a missing one disables that tool's rules.
        profile = json.loads((PI / "engineering-profile.json").read_text(encoding="utf-8"))
        matchers = profile["settings"]["guard"]["matchers"]
        self.assertEqual(matchers["bash"], {"param": "command", "type": "bash"})
        for tool in ("read", "write", "edit", "grep", "find", "ls"):
            self.assertEqual(matchers[tool], {"param": "path", "type": "glob"})

    def test_pdf_collision_filter_is_scoped_to_synced_copy(self):
        settings = json.loads((PI / "agent" / "settings.json").read_text(encoding="utf-8"))
        self.assertEqual(settings["skills"], ["!skills/synced/**/pdf/SKILL.md"])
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
