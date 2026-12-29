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
        self.assertEqual(set(cli), {"code-review-graph", "freehire"})
        for name, config in cli.items():
            app = json.loads((PI / "servers" / f"{name}.json").read_text(encoding="utf-8"))
            self.assertEqual(app["id"], name)
            for key in ("command", "args", "env", "url"):
                self.assertEqual(app.get(key), config.get(key))
            self.assertNotIn("headers", config)
            self.assertNotIn("headers", app)
            self.assertEqual(config["exposure"], "deferred")

    def test_cli_delegate_disables_recursive_discovery(self):
        source = (PI / "agent" / "extensions" / "environments-subagent.ts").read_text(encoding="utf-8")
        for flag in ("--no-extensions", "--no-mcp", "--no-skills", "--no-session", "--tools"):
            self.assertIn(flag, source)
        self.assertIn("shell: false", source)
        self.assertIn("ctx.ui.confirm", source)
        self.assertIn("const maxParallel = 4", source)


if __name__ == "__main__":
    unittest.main()
