---
name: drive-studio
description: Playtest and inspect the game in real Roblox Studio through its MCP. Use when `mise run play` can't answer: what the offline engine doesn't emulate, how the game feels in real Roblox, Studio's output, a screenshot of the running game, the game on a phone, a weak device or a bad connection, or the user's own place.
---

# Drive Studio

Studio is for what `mise run play` can't do: what the offline engine doesn't emulate (it says `not emulated offline`), how the game feels to play, and the user's own place.

## Open Studio

`mise run studio` opens Studio hidden on the world with the code synced in, or joins the session already running. It waits until Studio's MCP lists that Studio, then prints the `studio_id` to pass in every MCP call, whether the session is yours, and whether that Studio is the user's own: do what it says. `mise run studio:stop` ends the session when you're done; it ends only a session `mise run studio` started that no `mise run dev` terminal has joined, so it never ends the user's, and it closes Studio without saving, so sync the world's edits first (the `edit-world` skill). A hook blocks forge's own session commands (`forge up`, `forge down`, `forge restart`), so these tasks are the way in and out. To let the user watch, run `mise run studio --show`. `forge status --json` shows each part. <!-- when: language=luau -->
`mise run studio` opens Studio hidden on the world with the compiled code synced in, or joins the session already running. It waits until Studio's MCP lists that Studio, then prints the `studio_id` to pass in every MCP call, whether the session is yours, and whether that Studio is the user's own: do what it says. `mise run studio:stop` ends the session when you're done; it ends only a session `mise run studio` started that no `mise run dev` terminal has joined, so it never ends the user's, and it closes Studio without saving, so sync the world's edits first (the `edit-world` skill). A hook blocks forge's own session commands (`forge up`, `forge down`, `forge restart`), so these tasks are the way in and out. To let the user watch, run `mise run studio --show`. `forge status --json` shows each part and the last compile's errors. <!-- when: language=typescript -->

- **To change the world** rather than look at it, follow the `edit-world` skill: saving and syncing back happen there, and only when the user asked for the change.

## Drive it with the Studio MCP

Roblox's Studio MCP drives Studio. `mise run install` registers its server, named `Roblox_Studio`, with the agent tools on the user's machine, and Studio must have **Assistant → … → Manage MCP Servers → Enable Studio as MCP server** switched on. If its tools aren't available to you, ask the user to open Studio and switch that on: Claude Code then has them at once, another agent may need a restart. If that doesn't help, ask them to run `mise run install` again and restart the agent, or to turn on their agent under **Quick connect** in the same menu (Claude Code, Codex CLI, Cursor, Gemini CLI and VS Code are listed).

The MCP can change the place in ways this project doesn't keep, so leave these alone:

- **Scripts** (`multi_edit`, and `execute_luau` that sets a script's `Source` or makes a `Script`, `LocalScript` or `ModuleScript`): the code lives in `src/` and Rojo overwrites scripts in Studio. Change the files in `src/` and let forge sync them. A hook blocks it. <!-- when: language=luau -->
- **Scripts** (`multi_edit`, and `execute_luau` that sets a script's `Source` or makes a `Script`, `LocalScript` or `ModuleScript`): the code lives in `src/` and Rojo overwrites scripts in Studio. Change the TypeScript and let forge sync it. A hook blocks it. <!-- when: language=typescript -->
- **Saving** (`save_place`): saving and syncing back to `world/` happen in the `edit-world` skill, and only when the user asked for the change.
- **Places** (`close_place`, `open_place`): never close or switch the place a Studio has open. It may hold the user's unsaved work, or be the session `mise run studio` keeps.
- **Assets** (`insert_asset`, `generate_*`, `upload_image`): only as part of a world change the user asked for, through `edit-world`.
- **The live game** (`open_cloud_invoke`, and `execute_luau` that reaches DataStores, MemoryStores, messaging or HTTP): it publishes, restarts servers and changes real players' data, and a hook blocks it. Tell the user what you would run. The hook only sees the names in your code, so Luau that calls the game's own modules, which use DataStores, gets past it: don't run code that saves player data, and in Studio's settings keep API access off unless the user turned it on.

1. Pass the `studio_id` `mise run studio` printed in every call. Leave every other Studio alone: it's the user's or another checkout's.
2. Inspect without running code: `search_game_tree`, `inspect_instance`, `script_grep`.
3. Playtest: `start_stop_play`, then play as the user would with `user_mouse_input`, `user_keyboard_input` and `character_navigation`. Read `get_console_output`, and look with `screen_capture`; the output also holds Studio's own lines (its MCP plugin connecting, an asset of Roblox's that fails to load), so judge the game by what its code prints and errors. A button's path for the mouse starts with `LocalPlayer` (`LocalPlayer.PlayerGui.ScreenGui.TextButton`); read what a click did with `execute_luau` on the client, such as the button's `Text`.

   To jump through a course, script the character on the `Client` with `execute_luau`: `Humanoid:MoveTo` toward the next platform, then `Humanoid:ChangeState(Enum.HumanoidStateType.Jumping)` at its edge (setting `Humanoid.Jump` from a script may do nothing), and read where `HumanoidRootPart` ends up.
4. `execute_luau` runs Luau when the tools above can't answer. It runs as a plugin, so its `_G` isn't the game's.
5. For the game on a phone or with little memory, follow [phones.md](phones.md). For the rest, load Roblox's own skill with `get_roblox_skill`: `rbx-network-simulator` for lag and a bad connection, `rbx-debug` for breakpoints, `rbx-perf-profiling` for the MicroProfiler, `rbx-scene-analysis` for memory and leaks. `list_roblox_skills` has the others. Its skill for unit tests is the exception: this game's tests run in r-engine (the `write-tests` skill).

## Finish

If what you found is worth a test (the `write-tests` skill says when), add it, so it's checked without Studio from then on. Then end the session if it's yours, and tell the user what you played and saw.
