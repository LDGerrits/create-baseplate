---
title: World and Studio
description: Where the map lives, how Studio fits in, and how an agent builds in it.
---

## Working in Studio

```sh
mise run dev
```

This opens Studio on your game with the code synced in, and keeps it in sync as you edit. Each git worktree gets its own Studio, so agents working in parallel don't share one.

## The map in files

By default the map and lighting live in `world/`, next to the code. You build in Studio as usual, and `mise run save` writes your edits back into `world/`. The game is always built from these files, so an edit you never saved back is lost on the next build.

Each model is a file. Git shows the changes to it as text and merges edits to different parts, so two people can work on the map at once. Build one `Model` per area or asset, so each is its own file. Terrain is the exception: one person edits it at a time.

Code reaches parts of the map through generated types. `Workspace.SpawnLocation` only type-checks if that part exists, so a renamed part breaks the check, not the game.

Some tips:

- Put assets clients need in `ReplicatedStorage.Assets`, and server-only ones in `ServerStorage`.
- For many copies of one asset, keep it once and place tagged markers where copies go. The `edit-world` skill shows how.
- Roblox can't publish unions from the command line, so the check fails on one: export it from Studio and import it as a `MeshPart`.
- Source art files (`.fbx`, `.blend`, `.psd`) go in Git LFS. Run `git lfs install` once per machine.

## The map in Studio

With `--managed partial`, Studio keeps the place and its map, and the files hold only the code. `mise run dev` serves the code: open your place in Studio and press **Connect** in the Rojo plugin. You save and publish from Studio.

Code can't know what's in the map, so it finds parts with `WaitForChild` and checks what it gets. Tests run in a place made from the code alone, so a test makes the parts it needs.

## Agents in Studio

Agents drive Studio through Roblox's Studio MCP server: they playtest, read the output, press keys and take screenshots. With it, an agent can build in your map too. To turn it on, enable **Studio as MCP server** under Assistant, Manage MCP Servers in Studio, then restart your agent. `mise run install` has already registered it with your agent tools.

With your place in Studio (`--managed partial`), an agent finds it from Studio's Start Page and opens it itself when no place is open. It never closes or switches a place you have open, and it leaves saving to you.
