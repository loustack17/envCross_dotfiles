import json
import pathlib
import tomllib
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]


class NativeAIConfigTests(unittest.TestCase):
    def test_claude_hooks_use_direct_executables_and_linked_statusline(self):
        settings = json.loads((ROOT / "ai-assistants/.claude/settings.json").read_text(encoding="utf-8"))
        self.assertEqual(settings["statusLine"], {"type": "command", "command": "bash ~/.claude/statusline.sh"})
        self.assertTrue((ROOT / "ai-assistants/.claude/statusline.sh").is_file())
        self.assertNotIn("autoMode", settings)
        self.assertTrue(all(enabled for name, enabled in settings["enabledPlugins"].items() if not name.endswith("@synced")))
        self.assertEqual(settings["hooks"]["PostToolUse"][0]["matcher"], "Edit|Write")
        pdf_guard = "python3 ~/.claude/skills/claude-tools/hooks/pdf-guard.py"
        self.assertEqual(settings["hooks"]["PreToolUse"][0]["hooks"][0]["command"], pdf_guard)
        self.assertTrue((ROOT / "ai-assistants/SKILLS/claude-tools/hooks/pdf-guard.py").is_file())
        for event in settings["hooks"].values():
            for matcher in event:
                for hook in matcher["hooks"]:
                    self.assertNotIn("shell", hook)
                    if hook["command"] != pdf_guard:
                        self.assertEqual(hook["command"], "code-review-graph")
                        self.assertIsInstance(hook["args"], list)

    def test_codex_uses_one_shared_config_without_model_profiles(self):
        source = ROOT / "ai-assistants/.codex"
        settings = tomllib.loads((source / "config.toml").read_text(encoding="utf-8"))
        self.assertNotIn("profiles", settings)
        self.assertNotIn("profile", settings)
        self.assertEqual(list(source.glob("*.config.toml")), [])

    def test_installers_link_both_native_config_sources_without_generators(self):
        windows = (ROOT / "install.nu").read_text(encoding="utf-8")
        linux = (ROOT / "install.sh").read_text(encoding="utf-8")
        self.assertIn('{src: $codex_config, dest: ($codex_system_home | path join "config.toml")', windows)
        self.assertNotIn('{src: $codex_config, dest: ($codex_home | path join "config.toml")', windows)
        self.assertIn('path join ".codex" "local" "windows" "config.toml"', windows)
        self.assertIn('"$codex_user_source" "$HOME/.codex/config.toml"', linux)
        self.assertIn('if [[ -f "$codex_user_source" ]]; then', linux)
        self.assertIn('/ai-assistants/.codex/local/', (ROOT / ".gitignore").read_text())
        self.assertIn('"$codex_system_source" /etc/codex/config.toml', linux)
        self.assertIn('case "$name" in claude-code|codex) continue ;; esac', linux)


if __name__ == "__main__":
    unittest.main()
