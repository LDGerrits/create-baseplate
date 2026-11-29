---
"create-baseplate": minor
---

`create-baseplate adopt` adds Baseplate to a Luau game that Rojo already builds: mise with the pins of its `rokit.toml`, `aftman.toml` or `foreman.toml` (and a check that fails when the two drift apart), a check from the tools it configures, and, unless `--tools-only`, an `AGENTS.md`, the stop hook, a guard and Studio's MCP. Creating a game in a folder that holds a Roblox project now asks whether to add the agent setup, the tools only, or start in another folder.
