---
"create-baseplate": patch
---

`mise run install` registers Roblox Studio's MCP server (`Roblox_Studio`) with the agent tools on your machine, so agents can playtest and look at Studio without setup: Claude Code (in the game's local settings), Codex CLI, Cursor and Gemini CLI, those that are installed, when Studio is. It reads Studio's launcher on Windows, macOS and WSL, never writes a project file, skips CI, and leaves an existing `Roblox_Studio` entry alone. `BASEPLATE_NO_STUDIO_MCP=1` turns it off. Studio still needs **Enable Studio as MCP server** switched on.
