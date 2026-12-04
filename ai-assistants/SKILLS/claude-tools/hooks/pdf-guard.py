import json
import pathlib
import sys
import tempfile

event = json.load(sys.stdin)
pdf = pathlib.Path(event.get("tool_input", {}).get("file_path", ""))
if pdf.suffix.lower() != ".pdf":
    sys.exit(0)

converted = pathlib.Path(tempfile.gettempdir()) / f"{pdf.stem}.md"
if converted.is_file() and pdf.is_file() and converted.stat().st_mtime >= pdf.stat().st_mtime:
    sys.exit(0)

reason = (
    f'Convert the PDF first: markitdown "{pdf}" -o "{converted}", then Read "{converted}". '
    "If that output is empty or garbled, or figures and layout matter, Read the PDF again."
)
print(json.dumps({
    "hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason,
    }
}))
