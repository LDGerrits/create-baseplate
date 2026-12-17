---
"create-baseplate": patch
---

The agent hooks run on native Windows in Cursor, Gemini CLI and Copilot, and in Codex started in any folder of the game. In PowerShell, `.agents/hooks/run` starts `.agents/hooks/run.cmd`, which runs the hook even when Windows' execution policy runs no scripts, finds mise where its installers put it, passes text that isn't ASCII through intact, and keeps the guard blocking Studio's live tools and publishing when mise is missing. `mise run doctor` warns when Claude Code is installed on Windows without Git Bash, which its hooks need. A game created on Windows keeps its hook scripts executable for clones on macOS and Linux.
