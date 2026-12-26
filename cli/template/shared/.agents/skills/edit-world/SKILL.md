---
name: edit-world
description: Build, change or inspect the game's world, the map, lighting and placed models in world/, through Roblox Studio and its MCP. Use when building a map, a level or a model, adding or moving parts, changing lighting, syncing Studio's edits back, bringing in a map built on Roblox (a link to a place or a .rbxl file), or asked what the map looks like.
---

# Edit the world

The world lives in `world/` as files, apart from the code:

- `world/default.project.json` maps each world service to a project file beside it, which holds the service's properties (`$properties`: a light's brightness, the workspace's gravity, `StreamingEnabled`), and a folder of its instances. It maps `Workspace`, `Lighting`, `ReplicatedStorage.Assets` (what clients need), `ServerStorage` (server only), `StarterGui`, `StarterPack`, `StarterPlayer` (its settings and `StarterCharacter`), `SoundService`, `Teams`, `MaterialService` and `LocalizationService`, and the settings of `Players`, `HttpService`, `VoiceChatService` and `TextChatService` with its chat configurations. The code owns the rest of `ReplicatedStorage` (shared code, packages), `ServerScriptService` and `StarterPlayerScripts`.
- Each direct child of a mapped service or folder is its own file, so names there must be unique, also without regard to capitals (`Rock` and `rock` are one file), and usable as a file name (no trailing space, `/`, `:`); syncback writes nothing otherwise. Parts that share a name go in a `Folder` (`Workspace.Trees`), which becomes one file once names in it repeat. Loose parts are one file each; a `Model` or `Folder` becomes one `.rbxm` (`world/Workspace/Town.rbxm`) and its names can repeat inside. A `Sky`, `Sound` or `ParticleEmitter` is a `.model.json`, and a folder or `Tool` is a folder. Syncback picks the type, and an instance keeps it.
- Rojo serves only the code; Studio opens a place built from `world/` alone; syncback writes Studio's edits into `world/` and never touches code.
- `game.project.json` (generated) joins code and world for builds and tests. `sourcemap.json` (generated from it) types every world instance for luau-lsp, so code can write `workspace.SpawnLocation` and the check fails on a part that isn't there. <!-- when: language=luau -->
- `game.project.json` (generated) joins code and world for builds and tests. `src/world.d.ts` (generated) types every world instance, so code can write `Workspace.SpawnLocation`. <!-- when: language=typescript -->

## Build in Studio

Build and change the world in Studio, through its MCP; the files follow by syncing back.

1. `mise run studio` opens a hidden Studio on the world, with the code synced in, or joins the session already running, and prints its `studio_id`: pass it in every MCP call, and leave every other Studio alone (it's the user's or another worktree's).
2. Build (below), and look at what you built.
3. `mise run save`: forge saves the place, then syncback writes the edits into `world/` and regenerates the types. It refuses instances neither the code nor `world/` maps: move them under a mapped folder, or map their service in `world/default.project.json`. A changed setting of a service `world/` doesn't map doesn't stop it: it names the setting and the line that keeps it. When `world/` changed since the place was built, such as by a pull, it merges Studio's edits in rather than writing over the pull, and a conflict fails the save with the steps to resolve it ([merges.md](merges.md)).
4. Read what the save prints. It rebuilds the place from `world/` and compares it with what Studio saved, so anything the files don't hold is named, with its instance and property: those edits are lost at the next rebuild. Make them another way, or tell the user. Each changed world file should be something you meant to build. A file you didn't touch, or a class you didn't add, is a stray edit: undo it in Studio and save again. The save fails until its map check passes.
5. `mise run check`, then `mise run studio:stop`: it ends the session only if `mise run studio` started it, so run it either way.

`mise run studio:restart` rebuilds Studio's place from `world/` and prints the new `studio_id`. Run it after a pull or any edit of `world/`'s files: they reach Studio only that way, since Rojo serves just the code. It syncs back what Studio saved first and drops what it didn't, so `mise run save` first. It leaves a Studio a `mise run dev` terminal holds to the user, and says so.

### Build

- **One `execute_luau` call per piece:** a script that makes a whole platform, room or row of trees, not a call per part. Put what you build under `Workspace` (or a folder of related models), assets the game clones in `ReplicatedStorage.Assets` or `ServerStorage`, and UI designed in Studio in `StarterGui`. Name the parts that matter; syncback names the files after them.
- **Anchor what stays put:** every part that isn't meant to move by physics is `Anchored`, or welded to an anchored part. A part that should move by physics (a ball, a crate) gets the attribute `Physics` = `true`, on it or its model, and the map check leaves it alone. Run a build script once: running it again builds a second copy in the same place, which the map check reports.
- **Undo:** each `execute_luau` call is one step in Studio's history, so `game:GetService("ChangeHistoryService"):Undo()` in the next call takes back the last one.
- **Assets made by AI or taken from the store** (`generate_*`, `insert_asset`): only when the user asked for them, since each uploads a permanent asset to their account or puts someone else's in the game. Models, meshes, unions and source art: [art.md](art.md).

### Look at it

- **In Studio:** `screen_capture` from two or three angles that frame what you built. It works on forge's hidden Studio; if it times out, try once more, then render offline.
- **Offline:** `mise run render --focus Workspace.<Model>` builds the game and prints the paths of two pictures framed on it (from an angle and from above); open them. Without an instance it frames the whole map. Run it again after a change: it keeps the last pictures, takes the same camera, and says which parts changed. For what is at a point in a picture, `r-object inspect build/render/<folder> --view iso --at <x>,<y>` names the part and gives its world position.
- **In play:** for a course or anything players move through, playtest it with the `drive-studio` skill. You can go on building during the playtest and try the change without stopping: what you change in Edit stays in the place, while a change on the Server or Client lasts only until the playtest stops. Stop it before `mise run save`.

### Bring in a map built on Roblox

When the user gives a link to a place, or a `.rbxl` file, and wants its map in the game: `mise run world:pull <link, ID or file>` (`mise run world:pull lobby <link>` in a multi-place game). When they say they built more in a place that was pulled before, `mise run world:pull` alone.

1. Commit `world/` first; the pull refuses otherwise.
2. The first pull adds and updates, and lists what the place doesn't have, which stays. Later pulls bring in only what changed in the place, deletions too. If this game was published to the place before someone built there, give a first pull `--base <commit>` with that commit.
3. A conflict prints its steps: ask the user which side they want when it isn't clear. The next pull waits until each is resolved.
4. Tell the user what the pull says it left out, lost or replaced, such as lighting they may want back (`git restore` that file before the commit, and later pulls leave it alone).
5. `mise run check`, then commit `world/` and `.baseplate/pulls` together: the second is what the next pull compares with.

Parts that share a name directly in `Workspace`, `ServerStorage` or `ReplicatedStorage.Assets` arrive in a `Folder` (`Workspace.PartGroup`), which the pull names. Their paths change with that, so check the code that looks for them. Repeated names in another service, such as `Lighting`, stop the pull: the user renames them in the place, or saves a copy as a file for you to change.

### Change a value

A hand edit can't touch an `.rbxm`: change it in Studio and `mise run save`. A service's own settings, such as the time of day or the workspace's gravity, are `$properties` in `world/lighting.project.json` or `world/workspace.project.json`: set them in Studio during a session and the save writes them there (as typed: `0.6`, not the float Studio stores); or, with no session running, edit the file and run `mise run check`.

## Gotchas

- Anything in a service or folder that neither the code nor `world/` maps is lost, so the save refuses it. To keep a service not listed above, such as `ReplicatedFirst`, give it a folder in `world/` and map it in `world/default.project.json`; a node can take children from both the code and the world, but the world can't add to a folder the code maps with `$path`, and a setting can't be in both.
- `mise run save` can't read collision groups, and says so only the first time. After changing them, save in Studio itself too (`save_place` in the MCP): the session writes that save into `world/` with them.
- An attribute or property set to `math.huge` isn't kept, and the save says so. Use a large number.
- `Workspace` streams, so a model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present): set it on the model in Studio.
- A git merge, a diff that shows less than you changed, a weld into another file, or Terrain: [merges.md](merges.md).
