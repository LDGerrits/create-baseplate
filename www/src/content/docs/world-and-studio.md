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

By default the map and lighting live in `world/`, next to the code. You build in Studio as usual, and `mise run save` writes your edits back into `world/` (so does saving in Studio while `mise run dev` runs). The game is always built from these files, so an edit you never saved back is lost on the next build.

Each model is a file. Git shows the changes to it as text and merges edits to different parts, so two people can work on the map at once. Build one `Model` per area or asset, so each is its own file. Terrain is the exception: one person edits it at a time.

Code reaches parts of the map through generated types. `Workspace.SpawnLocation` only type-checks if that part exists, so a renamed part breaks the check, not the game.

### Working with a builder

A builder works in Studio and needs three habits:

1. Run `mise run dev`, and build in the Studio it opens, not in a copy of the place.
2. Save with Ctrl+S, or Cmd+S on a Mac. While `mise run dev` runs, each save is written into `world/`.
3. Commit `world/` and push, like code. Pull before starting. Studio shows the map as it was when it opened: after a later pull, press Ctrl+C in `mise run dev`, close Studio and start again.

To build together live in one Team Create place, choose `--managed partial` instead.

### What can go wrong

Studio saves its own file format and updates itself about every week. Rojo, which turns that file into `world/` and back, is made by the community and follows later. So now and then something new in Studio doesn't make the trip. Baseplate guards the trip where it can:

- A save stops when the place holds instances that `world/` doesn't map, and names each service setting it leaves out.
- After each save, the map is built again from the files and compared with what Studio saved. Whatever is missing or different is named, while Studio's place still has it.
- Every change is in git, so a bad save is a diff you can undo.
- Each Baseplate release pins versions of Rojo and the other tools that were tested together, and `mise run upgrade` moves your game to them.

Two things to know:

- An attribute that refers to an instance makes the save fail. Use an `ObjectValue`.
- Names next to each other must differ by more than capitals. `Rock` and `rock` would be one file.

### What the map costs to draw

```sh
mise run cost                  # what costs a phone most, and what would cut it
mise run cost --try 2          # what the second suggestion saves, with pictures
```

It looks at the map from its densest spots and estimates the time a phone needs for one frame. Run it again after a change, and it shows the last result next to the new one. The numbers are estimates from [r-object](https://github.com/Anime-Vanguards/r-object), good for finding the expensive parts, so check the result on a real phone.

### Tips

- Put assets clients need in `ReplicatedStorage.Assets`, and server-only ones in `ServerStorage`.
- For many copies of one asset, keep it once, place tagged parts where copies go, and have the server put a copy at each.
- Roblox can't publish unions from the command line, so the check fails on one: export it from Studio and import it as a `MeshPart`.
- Source art files (`.fbx`, `.glb`, `.blend`, `.psd`) go in Git LFS. Run `git lfs install` once per machine.

## Images, sounds and 3D models

Roblox shows an image, a sound or a mesh only once it's uploaded, and code points to it by its ID. An upload is permanent and is checked by Roblox's moderation, so look at what you have first.

### Images and sounds

A few are easiest to upload in Studio or on Creator Hub, with their IDs in one module of your code.

With many, [Asphalt](https://github.com/jackTabsCode/asphalt) uploads a folder of them and writes that module, with types. Baseplate doesn't install it, because a new game has nothing to upload yet. To add it, pin `"github:jackTabsCode/asphalt"` under `[tools]` in `mise.toml`, run `mise lock` and `mise install`, and describe the folder in an `asphalt.toml`:

```toml
[creator]
type = "user" # or "group"
id = 123456   # yours

[codegen]
typescript = true # leave out in a Luau game

[inputs.assets]
path = "assets/**/*"
output_path = "src/shared"
```

Then give `mise.toml` a task for it, which reads `ASPHALT_API_KEY` from `.env`: a key with `asset:read` and `asset:write`.

```toml
[tasks.assets]
run = "node .baseplate/tooling/scripts/with-env.ts ASPHALT_API_KEY -- asphalt sync"
```

The task uploads what is new or changed. Commit the `asphalt.lock.toml` it writes, or the next run uploads everything again.

### 3D models

Bring a model in with Studio's [3D Importer](https://create.roblox.com/docs/studio/importer), under `ReplicatedStorage.Assets` or in the map, and run `mise run save`. The importer takes `.fbx`, `.gltf`, `.glb` and `.obj`, shows the scale and what's wrong before it uploads, and allows 20,000 triangles for each mesh. Keep the source in a folder such as `art/`.

It doesn't matter what made the file:

- **Blender**, by hand or by an agent that writes Blender scripts.
- **three.js**, which suits an agent: it writes the model as code, looks at it in a browser, and exports it with three.js's `GLTFExporter` as a `.glb`. Give it its colours as textures or vertex colours, which Roblox's importer reads; its docs don't promise a plain material colour. Only the model comes along: lights, shaders and what the scene does are made again in Roblox.
- **Roblox's own generator**, which an agent can use through Studio when you ask for a model. That skips the file.

For a simple shape you need none of these: an agent builds it from parts, in Studio or in code, and `mise run render` shows it without uploading anything.

Roblox's Studio MCP can also upload a model file for an agent. Baseplate's hook refuses the tool for that, `open_cloud_invoke`, as it reaches the live game too. So importing a file is a step you do yourself.

## The map in Studio

With `--managed partial`, Studio keeps the place and its map, and the files hold only the code. `mise run dev` serves the code: open your place in Studio and press **Connect** in the Rojo plugin (`mise run doctor` says how to install it). You save and publish from Studio.

Code can't know what's in the map, so it finds parts with `WaitForChild` and checks what it gets. Tests run in a place made from the code alone, so a test makes the parts it needs.

## Agents in Studio

Agents drive Studio through Roblox's Studio MCP server: they playtest, read the output, press keys and take screenshots. With it, an agent can build in your map too. To turn it on, enable **Studio as MCP server** under Assistant, Manage MCP Servers in Studio. `mise run install` has already registered it with your agent tools. Claude Code has the tools at once; restart another agent if it doesn't.

With your place in Studio (`--managed partial`), an agent finds it from Studio's Start Page and opens it itself when no place is open. It never closes or switches a place you have open, and it leaves saving to you.
