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

### Bringing in a map built on Roblox

Someone builds in a place on Roblox, or your map was never in files? Give your agent the link to the place, or run:

```sh
mise run world:pull https://www.roblox.com/games/123456/My-Map
```

The first pull adds and updates what the place has, and leaves the rest of your map alone. So a place with only a map in it doesn't delete your UI. The pull remembers the place, for your whole team. From then on this brings in what changed there since, deletions included:

```sh
mise run world:pull
```

- **Build in as many places as you like**, such as one for each area. A pull takes from each only what was changed in it.
- **Your own edits stay.** When you and the place changed the same thing, the pull stops and says how to choose.
- **Loose parts with the same name are put in a folder.** Each thing directly in `Workspace` is a file named after it, so forty parts called `Part` arrive as `Workspace.PartGroup`. The place itself stays as it is.
- **Nothing goes to Roblox.** Your dev and live places get the map when you [publish](/publishing/), so what players get always comes from git.
- **In a game with several places**, name the one the map is for: `mise run world:pull lobby 123456`.
- **To undo a pull**, run the command it ends with. `world/` has to be committed before a pull, so nothing else is lost.
- **When you don't want something from a first pull**, such as the place's lighting, put yours back with git before you commit. Later pulls leave it alone, until it changes in the place.

Downloading needs a key, `ROBLOX_ASSET_DELIVERY_API_KEY` ([Keys](/keys/)). Without one, save a copy of the place from Studio and pull the file: `mise run world:pull map.rbxl`. A file isn't remembered, so each pull of one is like a first.

Is the place an older version of this game, which you published and someone then edited? Name the commit it came from in the first pull, `--base v1.2`, and the pull knows which differences are theirs. `mise run world:pull --help` lists the other options.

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

Ask your agent for a model and it follows the `make-models` skill:

- **A simple shape** it builds from parts, in Studio or in code, with nothing to upload.
- **A prop, scenery or a building piece** it writes as a [three.js](https://threejs.org) script in `art/`. `mise run model art/chest.mjs` runs that script, writes `art/chest.glb`, and pictures it from four sides as Roblox draws it.
- **Something sculpted, or a character with bones,** is work for [Blender](https://www.blender.org), which an agent can also write scripts for. You install it yourself.

`mise run model` takes any `.glb`, also one you made or bought, and says what to fix before you upload it: more than the 20,000 triangles Roblox takes a mesh, holes and faces turned inwards, and colors Roblox would leave out. The picture comes from an offline renderer.

Importing is a step you do yourself, because an upload is permanent. Use Studio's [3D Importer](https://create.roblox.com/docs/studio/importer), put the model under `ReplicatedStorage.Assets` or in the map, and run `mise run save`. Keep the source in `art/`, which Git LFS stores.

Roblox's Studio MCP could upload a model file for an agent, but Baseplate's hook refuses that, as it does the Luau functions that upload. Its own generator makes a model in Studio when you ask for one, without a file.

## The map in Studio

With `--managed partial`, Studio keeps the place and its map, and the files hold only the code. `mise run dev` serves the code: open your place in Studio and press **Connect** in the Rojo plugin (`mise run doctor` says how to install it). You save and publish from Studio.

Code can't know what's in the map, so it finds parts with `WaitForChild` and checks what it gets. Tests run in a place made from the code alone, so a test makes the parts it needs.

## Agents in Studio

Agents drive Studio through Roblox's Studio MCP server: they playtest, read the output, press keys and take screenshots. With it, an agent can build in your map too. To turn it on, enable **Studio as MCP server** under Assistant, Manage MCP Servers in Studio. `mise run install` has already registered it with your agent tools. Claude Code has the tools at once; restart another agent if it doesn't.

With your place in Studio (`--managed partial`), an agent finds it from Studio's Start Page and opens it itself when no place is open. It never closes or switches a place you have open, and it leaves saving to you.
