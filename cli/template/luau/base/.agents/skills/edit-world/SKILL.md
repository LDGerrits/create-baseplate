---
name: edit-world
description: Build, change or inspect the game's world, the map, lighting and placed models in world/, through Roblox Studio and its MCP. Use when building a map, a level or a model, adding or moving parts, changing lighting, syncing Studio's edits back, or asked what the map looks like.
---

# Edit the world

The world lives in `world/` as files, apart from the code:

- `world/default.project.json` maps each world service to a project file beside it, which holds the service's properties (`$properties`: a light's brightness, the workspace's gravity, `StreamingEnabled`), and a folder of its instances. It maps `Workspace`, `Lighting`, `ReplicatedStorage.Assets`, `ServerStorage`, `StarterGui`, `StarterPack`, `StarterPlayer` (its settings and `StarterCharacter`), `SoundService`, `Teams` and `MaterialService`. The code owns the rest of `ReplicatedStorage` (shared code, packages), `ServerScriptService` and `StarterPlayerScripts`. `mise run save` refuses, and lists them, when the saved place holds instances neither the world nor the code maps: move them under a mapped folder, or map their service in `world/default.project.json`. Each direct child of a mapped folder is its own file, so names there must be unique; group what repeats in a `Model` or `Folder`. Each instance is an `.rbxm`, a binary file read as text with `rbx-merge` (below); a few classes, such as a `Sky` or a `Sound`, are a `.model.json`, and a folder or `Tool` is a folder.
- Rojo serves only the code; Studio opens a place built from `world/` alone; syncback writes Studio's edits into `world/` and never touches code.
- `game.project.json` (generated) joins code and world for builds and tests. `sourcemap.json` (generated from it) types every world instance for luau-lsp, so code can write `workspace.SpawnLocation` and the check fails on a part that isn't there.

Without Studio (a cloud session, or none installed), don't try to write `.rbxm` files: make what the feature needs from code when the server starts, and tell the user, who may want it in the world instead.

## Build in Studio

Build and change the world in Studio, through its MCP; the files follow by syncing back.

1. `mise run studio` opens a hidden Studio on the world, with the code synced in, or joins the session already running. It waits until Studio's MCP lists that Studio and prints its `studio_id`: pass it in every MCP call, and leave every other Studio alone (it's the user's or another worktree's).
2. Build (below), and look at what you built.
3. `mise run save`: forge saves the place, then syncback writes the edits into `world/`, formats the JSON and regenerates the types. It stops before writing, and says why, when the place holds instances neither the code nor `world/` maps (move them under a mapped folder, or map their service). When `world/` changed since the place was built, such as by a pull, it merges Studio's edits into it instead of writing over the pull, and prints what merged; the place doesn't show the pulled changes until `mise run studio:restart`, so run that after the sync: it prints the new `studio_id`. A conflict fails the sync and is listed with the steps to resolve it (below), as is a Studio edit to a file the pull deleted; resolve it, `mise run save` again, then `mise run studio:restart`.
4. Read the end of the save's output: a line for each world file that changed since the last commit (instances added and removed, by class; values changed), then the map check. Each line should be something you meant to build. A file you didn't touch, or a class you didn't add, is a stray edit: undo it in Studio and `mise run save` again. When the map check lists problems (a part or model built twice in one place, a part that falls when the game starts, a part below the kill height), fix each in Studio and `mise run save` again until it says `Map check: no problems.`; the save exits with an error until then. `git diff <file>` shows a file's details as text (once `mise run install` has run in this clone).
5. `mise run check`, then `mise run studio:stop`: it ends the session only if `mise run studio` started it, so run it either way.

### Build

- **One `execute_luau` call per piece**, with `datamodel_type` `Edit`: a script that makes a whole platform run, room or row of trees, not a call per part. Group what you build into one `Model` per area or asset, named for what it is, under `Workspace` (or a folder of related models); assets the game clones go in `ReplicatedStorage.Assets` (what clients need) or `ServerStorage` (server only), and UI designed in Studio in `StarterGui`: each becomes one `.rbxm` (`world/Workspace/Town.rbxm`), so a change shows in one small diff and two people on different areas don't collide. Name the parts that matter; syncback names the files after them. Loose parts in `Workspace` are one file each.
- **Anchor what stays put:** every part that isn't meant to move by physics is `Anchored`, or welded to an anchored part. A part that should move by physics (a ball, a crate) gets the attribute `Physics` = `true`, on it or its model, and the map check leaves it alone. Run a build script once: running it again builds a second copy in the same place, which the map check reports.
- **Undo:** each `execute_luau` call is one step in Studio's history, so `game:GetService("ChangeHistoryService"):Undo()` in the next call takes back the last one.
- **Many instances** (a few hundred and up): build in chunks of up to about 1000, each in a container that isn't parented yet; parent the chunk, then `task.wait()` once before the next. Studio is frozen until the script yields, and the MCP connection can drop.
- **Performance:** keep scenery anchored; turn off `CanCollide`, `CanTouch` and `CastShadow` on small decoration nobody walks into; give a light `Shadows` only where it shows. To measure, use Roblox's own skills in Studio (`list_roblox_skills`: profiling and scene analysis), and playtest on the slowest device the game targets.
- **What code reacts to** (lava, checkpoints, doors) gets a tag (`CollectionService:AddTag` in Studio) rather than a special name, as the game's components look for tags.
- **Assets made by AI or taken from the store** (`generate_scene`, `generate_procedural_model`, `generate_mesh`, `generate_material`, `generate_texture`, `insert_asset`): only when the user asked for them, since each uploads a permanent asset to their account or puts someone else's in the game. Start the generation tools with `async` `true` and wait with `wait_job_finished` when you need the result. A mesh comes back as a `MeshPart` that points to its asset ID, so it stays small in `world/`.

### Look at it

- **In Studio:** `screen_capture` with a `capture_id`, a `camera_position` and a `look_at_position`, from two or three angles that frame what you built. It works on forge's hidden Studio; if it times out, try once more, then render offline. Take a few pictures, not a series: each one is large in your context.
- **Offline:** `mise run render --focus Workspace.<Model>` builds the game and prints the paths of two pictures framed on it (from an angle and from above); open them. Without an instance it frames the whole map. Run it again after a change: it keeps the last pictures, takes the same camera, and says which parts changed. For what is at a point in a picture, `ror inspect build/render/<folder> --view iso --at <x>,<y>` names the part and gives its world position.
- **In play:** for a course or anything players move through, playtest it with the `drive-studio` skill.

### Read and review

- `rbx-merge textconv world/Workspace/Town.rbxm` prints a file's instances and properties as text, the same every time; the project files and any `.model.json` are plain JSON.
- `git diff`, `git log -p` and `git show` print that text for a changed `.rbxm` after `mise run install`; without it, git says the file is binary. `rbx-merge diff <old> <new>` compares two files directly.
- A merge combines two branches' edits to different instances or properties. When both changed the same property, git reports the file as conflicted and rbx-merge keeps its report in `.rbxmerge/<path>/conflicts.txt`: set `resolution = ours|theirs|base` for each conflict, run `rbx-merge resolve --stash-dir .rbxmerge/<path> --out <path>`, and `git add <path>`.

### Change a value

Make a change in Studio, as above, and run `mise run save`; a hand edit can't touch an `.rbxm`. A service's own settings, such as the time of day or the workspace's gravity, are `$properties` in `world/lighting.project.json` or `world/workspace.project.json`: set them in Studio during a session, and the sync writes them there (as typed: `0.6`, not the float Studio stores); or, with no session running, edit the file and run `mise run check`. If a forge session is running, `mise run studio:restart` rebuilds Studio's place from `world/`; it first syncs back what Studio saved, but not what it didn't save: run `mise run save` first.

## Art and large models

- Models from Studio's 3D Importer point to their meshes and textures by asset ID, so they stay small. A model that holds its mesh or physics data itself is a large blob in one property: its diff shows that the blob changed, not how, and two branches that both changed it conflict. Keep such a model as its own `Model`, so the rest of the area merges around it.
- Prefer a `MeshPart` to a union (`PartOperation`): Open Cloud's place publishing doesn't update unions, `SurfaceAppearance` or wrap layers, so after changing one the user publishes from Studio, and the check warns about each. Export a union and import it as a `MeshPart` instead.
- Source art (`.fbx`, `.blend`, `.psd`) goes outside `world/`, such as in `art/`. `.gitattributes` stores it in Git LFS, which each machine sets up once with `git lfs install`; it can't be merged, so lock a file (`git lfs lock <path>`) while you change it.
- Uploading a mesh or texture again gives it a new asset ID: update the instances that use it.

## Many copies of one asset

A copy placed by hand is a separate instance: changing the original leaves it as it was. To place an asset many times, keep it once and place markers:

1. Keep the asset in `world/ServerStorage/Props/`, as a model named after it, with its `WorldPivot` at its base, where it stands on the ground.
2. Where it stands, place a marker: an anchored, invisible, non-colliding Part named after the asset, tagged `Prop`, its pivot where the asset's goes.
3. A server service swaps each marker for the asset when the game starts: for each part `CollectionService` tags `Prop`, clone the model of its name, `PivotTo` the marker's pivot, parent it where the marker was, and destroy the marker. Give it a spec, and fail loudly on a marker whose asset is missing.

Changing the asset then changes every place it stands, and the world's files stay small. A render of `build/game.rbxl` shows the markers, not the assets: they're swapped in only when the game runs. To see them while you build, clone each asset to its marker's pivot under `workspace.CurrentCamera`: syncback ignores the camera, so the copies never reach `world/`, and they're gone after `mise run studio:restart`.

## Gotchas

- Syncback stops, writing nothing, when two instances directly under a mapped service or folder (`Workspace`, `Lighting`, `ReplicatedStorage.Assets`, `ServerStorage`, `StarterGui`, ...) share a name, or when a name can't be a file name (a trailing space, `/`, `:`). Group what repeats instead of renaming it: a `Model` or `Folder` (a forest, a row of lamps) becomes one `.rbxm`, and names repeat freely inside it.
- Write Studio's edits to files with `mise run save`, which saves the place before it syncs back: without a save, syncback reads the last saved place.
- Syncback picks the file type for a new instance (an `.rbxm` for a part or a model, a `.model.json` for a `Sky`, `Sound` or `ParticleEmitter`), and an instance keeps the type it has. A link between two files, such as a weld's `Part0` in another model, is a `Rojo_Target_<Property>` attribute holding the target's `Rojo_Id`, which textconv shows as an attribute.
- Studio joins touching parts with a `Snap` when it opens the place; syncback keeps the joint, with `Rojo_Id` attributes to link it. That, and Studio writing a file back with properties the original left out, can grow an `.rbxm` whose textconv diff shows little: the diff is what changed.
- `mise run studio:restart` rebuilds Studio's place from `world/`: forge syncs back what Studio saved first, and drops what it didn't save, so run `mise run save` first. It leaves a Studio a `mise run dev` terminal holds to the user, and says so.
- An edit to `world/`'s files reaches Studio only through `mise run studio:restart`. Rojo serves just the code, and its live sync couldn't set a MeshId, Terrain or a union anyway.
- Terrain is one blob that rbx-merge can't merge inside, so one person changes it at a time. When two branches both changed it, keep one side and redo the other's edit in Studio.
- Anything in a service or folder that neither the code nor `world/` maps is lost, so the save refuses it. To keep a service not listed above, such as `ReplicatedFirst`, give it a folder in `world/` and map it in `world/default.project.json`; a node can take children from both the code and the world, but the world can't add to a folder the code maps with `$path`, and a setting can't be in both.
- `Workspace` streams (`StreamingEnabled`): the client may not have a part yet. Client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances through the components pattern); server code can index the world directly. A model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present): set it on the model in Studio.
