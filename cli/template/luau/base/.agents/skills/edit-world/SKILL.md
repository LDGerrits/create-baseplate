---
name: edit-world
description: Build, change or inspect the game's world, the map, lighting and placed models in world/, through Roblox Studio and its MCP. Use when building a map, a level or a model, adding or moving parts, changing lighting, syncing Studio's edits back, or asked what the map looks like.
---

# Edit the world

The world lives in `world/` as files, apart from the code:

- `world/default.project.json` maps each world service (`Workspace`, `Lighting`) to a project file beside it, which holds the service's properties (`$properties`: a light's brightness, the workspace's gravity), and a folder of its instances. Each instance is an `.rbxm`, a binary file read as text with `rbx-merge` (below); a few classes, such as a `Sky` or a `Sound`, are a `.model.json`, and a folder or `Tool` is a folder.
- Rojo serves only the code; Studio opens a place built from `world/` alone; syncback writes Studio's edits into `world/` and never touches code.
- `game.project.json` (generated) joins code and world for builds and tests. `sourcemap.json` (generated from it) types every world instance for luau-lsp, so code can write `workspace.SpawnLocation` and the check fails on a part that isn't there.

## Build in Studio

Build and change the world in Studio, through its MCP; the files follow by syncing back.

1. `forge up --studio --syncback --json` opens a hidden Studio on the world, with the code synced in (the `drive-studio` skill has the details). The session is yours when `data.started` is `true`.
2. Call `list_roblox_studios` until a Studio whose `file` is `world.rbxl` appears: it attaches about half a minute after forge opens it. Use that one's `id` in every call. Any other Studio is the user's: leave it alone.
3. Build (below), and look at what you built.
4. `mise run sync`: forge saves the place, then syncback writes the edits into `world/`, formats the JSON and regenerates the types.
5. Review `git diff world/`: once `mise run install` has run in this clone, git shows an `.rbxm` as text. Keep what you built and undo the rest, such as an attribute a Studio plugin left.
6. `mise run check`, and `forge down --json` when you're done. Leave a session you didn't start running.

### Build

- **One `execute_luau` call per piece**, with `datamodel_type` `Edit`: a script that makes a whole platform run, room or row of trees, not a call per part. Group what you build into one `Model` per area or asset, named for what it is, under `Workspace` (or a folder of related models): each becomes one `.rbxm` (`world/Workspace/Town.rbxm`), so a change shows in one small diff and two people on different areas don't collide. Name the parts that matter; syncback names the files after them. Loose parts in `Workspace` are one file each.
- **Undo:** each `execute_luau` call is one step in Studio's history, so `game:GetService("ChangeHistoryService"):Undo()` in the next call takes back the last one.
- **Many instances** (a few hundred and up): build in chunks of up to about 1000, each in a container that isn't parented yet; parent the chunk, then `task.wait()` once before the next. Studio is frozen until the script yields, and the MCP connection can drop.
- **What code reacts to** (lava, checkpoints, doors) gets a tag (`CollectionService:AddTag` in Studio) rather than a special name, as the game's components look for tags.
- **Assets made by AI or taken from the store** (`generate_scene`, `generate_procedural_model`, `generate_mesh`, `generate_material`, `generate_texture`, `insert_asset`): only when the user asked for them, since each uploads a permanent asset to their account or puts someone else's in the game. Start the generation tools with `async` `true` and wait with `wait_job_finished` when you need the result. A mesh comes back as a `MeshPart` that points to its asset ID, so it stays small in `world/`.

### Look at it

- **In Studio:** `screen_capture` with a `capture_id`, a `camera_position` and a `look_at_position`, from two or three angles that frame what you built. It works on forge's hidden Studio; if it times out, try once more, then render offline. Take a few pictures, not a series: each one is large in your context.
- **Offline:** `mise run build`, then `ror render build/game.rbxl --focus Workspace.<Model> --views iso,top --json --out build/world-render`, and open the pictures. Without `--focus` it frames the whole baseplate. To compare before and after, render with `--ids` and, after the change, `--ids --camera-from <before folder>`; `ror diff <before> <after>` names the parts that changed.
- **In play:** for a course or anything players move through, playtest it with the `drive-studio` skill.

### Read and review

- `rbx-merge textconv world/Workspace/Town.rbxm` prints a file's instances and properties as text, the same every time; the project files and any `.model.json` are plain JSON.
- `git diff`, `git log -p` and `git show` print that text for a changed `.rbxm` after `mise run install`; without it, git says the file is binary. `rbx-merge diff <old> <new>` compares two files directly.
- A merge combines two branches' edits to different instances or properties. When both changed the same property, git reports the file as conflicted and rbx-merge keeps its report in `.rbxmerge/<path>/conflicts.txt`: set `resolution = ours|theirs|base` for each conflict, run `rbx-merge resolve --stash-dir .rbxmerge/<path> --out <path>`, and `git add <path>`.

### Change a value

Make a change in Studio, as above, and sync it back; a hand edit can't touch an `.rbxm`. For a service's own settings, such as a light's brightness or the workspace's gravity, edit `$properties` in `world/lighting.project.json` or `world/workspace.project.json` and run `mise run check`. If a forge session is running, `forge restart` rebuilds Studio's place from `world/`; sync first, or Studio's unsynced edits are lost.

## Art and large models

- Models from Studio's 3D Importer point to their meshes and textures by asset ID, so they stay small. A model that holds its mesh or physics data itself is a large blob in one property: its diff shows that the blob changed, not how, and two branches that both changed it conflict. Keep such a model as its own `Model`, so the rest of the area merges around it.
- Prefer a `MeshPart` to a union (`PartOperation`): Open Cloud's place publishing doesn't update unions, `SurfaceAppearance` or wrap layers, so after changing one the user publishes from Studio, and the check warns about each. Export a union and import it as a `MeshPart` instead.
- Source art (`.fbx`, `.blend`, `.psd`) goes outside `world/`, such as in `art/`. `.gitattributes` stores it in Git LFS, which each machine sets up once with `git lfs install`; it can't be merged, so lock a file (`git lfs lock <path>`) while you change it.
- Uploading a mesh or texture again gives it a new asset ID: update the instances that use it.

## Many copies of one asset

A copy placed by hand is a separate instance: changing the original leaves it as it was. To place an asset many times, keep it once and place markers:

1. Keep the asset in `world/ServerStorage/Props/`, as a model named after it (add `ServerStorage` to the world as the last gotcha says).
2. Where it stands, place a marker: an anchored, invisible, non-colliding Part named after the asset, tagged `Prop`, its pivot where the asset's goes.
3. A server service swaps each marker for the asset when the game starts: for each part `CollectionService` tags `Prop`, clone the model of its name, `PivotTo` the marker's pivot, parent it where the marker was, and destroy the marker. Give it a spec, and fail loudly on a marker whose asset is missing.

Changing the asset then changes every place it stands, and the world's files stay small. A render of `build/game.rbxl` shows the markers, not the assets: they're swapped in only when the game runs.

## Gotchas

- Syncback stops, writing nothing, when two instances directly under `Workspace` or `Lighting` share a name, or when a name can't be a file name (a trailing space, `/`, `:`). Group what repeats instead of renaming it: a `Model` or `Folder` (a forest, a row of lamps) becomes one `.rbxm`, and names repeat freely inside it.
- Sync with `mise run sync`, which saves before it syncs: without a save, syncback reads the last saved place.
- Syncback picks the file type for a new instance (an `.rbxm` for a part or a model, a `.model.json` for a `Sky`, `Sound` or `ParticleEmitter`), and an instance keeps the type it has. A link between two files, such as a weld's `Part0` in another model, is a `Rojo_Target_<Property>` attribute holding the target's `Rojo_Id`, which textconv shows as an attribute.
- Studio joins touching parts with a `Snap` when it opens the place; syncback keeps the joint, with `Rojo_Id` attributes to link it.
- `forge restart` rebuilds Studio's place from `world/` and drops the edits you haven't synced: run `mise run sync` first.
- An edit to `world/`'s files reaches Studio only through `forge restart`. Rojo serves just the code, and its live sync couldn't set a MeshId, Terrain or a union anyway.
- Terrain is one blob that rbx-merge can't merge inside, so one person changes it at a time. When two branches both changed it, keep one side and redo the other's edit in Studio.
- A service lives in the code or the world, never both. To add one, such as `SoundService`, give it a project file and a folder like `Workspace`, and map it in `world/default.project.json`.
