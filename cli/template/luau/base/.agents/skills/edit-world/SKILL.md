---
name: edit-world
description: Change or inspect the game's world, the map, lighting and placed models in world/. Use when adding or moving parts or models, changing lighting, syncing Studio's edits back, or asked what the map looks like.
---

# Edit the world

The world lives in `world/` as files, apart from the code:

- `world/default.project.json` maps each world service (`Workspace`, `Lighting`) to a project file beside it, which holds the service's properties, and a folder of its instances. An instance is a `.model.json`; Terrain is an `.rbxm`.
- Rojo serves only the code; Studio opens a place built from `world/` alone; syncback writes Studio's edits into `world/` and never touches code.
- `game.project.json` (generated) joins code and world for builds and tests. `sourcemap.json` (generated from it) types every world instance for luau-lsp, so code can write `workspace.SpawnLocation` and the check fails on a part that isn't there.

## Look at it

`mise run build`, then `ror render build/game.rbxl --views iso,top --out build/world-render`, and open the pictures. No Studio needed.

- One model: add `--focus Workspace.<Name>`.
- Add `--json` for one line of output instead of the summary, which is long.
- Before and after a change: render before with `--ids`; after the change, render again with `--ids --camera-from <before folder>`, so both use one camera. `ror diff <before> <after>` then names the parts that changed and writes a `.diff.png` per view.

## Change it in Studio

1. Start the session in the background: `forge up --studio --syncback`. Studio opens on the world and Rojo adds the code. `forge status` shows each part.
2. Edit in Studio: by hand, or through the Studio MCP's `execute_luau` with `datamodel_type` `Edit` (see the `drive-studio` skill).
3. Run `mise run sync`. forge saves the place through its Studio plugin, without showing Studio or taking focus, then syncback writes the edits into `world/`, sorts the JSON and regenerates the types.
4. Read the diff of `world/`. Remove anything you didn't mean to change, such as an attribute a Studio plugin left.
5. Run `mise run check`, and `forge down` when you're done.

## Change it in files

Edit or add a `.model.json` under `world/<Service>/`, then run `mise run check`. A new part needs no `Rojo_Id`; syncback adds one when it needs to link it:

```json
{
	"className": "Part",
	"properties": {
		"Anchored": true,
		"CFrame": [12, 3, 20, 1, 0, 0, 0, 1, 0, 0, 0, 1],
		"Color": { "Color3uint8": [163, 162, 165] },
		"Material": "Concrete",
		"Size": [16, 6, 1],
		"Tags": ["Climbable"]
	}
}
```

If a forge session is running, `forge restart` rebuilds Studio's place from `world/`.

## Art and large models

- Models from Studio's 3D Importer point to their meshes and textures by asset ID, so they stay small as `.model.json`. Anything else that holds its mesh or physics data itself is a binary blob that makes large, unreadable JSON: save such a model as an `.rbxm` over its path under `world/` (in Studio, **Save to File**), and syncback keeps it binary from then on.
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

- Sync with `mise run sync`, which saves before it syncs: without a save, syncback reads the last saved place.
- Syncback writes each new instance as a `.model.json`, because `mise.toml` sets `ROJO_SYNCBACK_DEBUG=2`. A link to another instance, such as a weld's `Part0`, is a `Rojo_Target_<Property>` attribute holding that instance's `Rojo_Id`. An instance keeps the file type it already has: read an `.rbxm` with Lune, `roblox.deserializeModel(fs.readFile(path))`.
- Studio joins touching parts with a `Snap` when it opens the place; syncback keeps the joint, with `Rojo_Id` attributes to link it.
- `forge restart` rebuilds Studio's place from `world/` and drops the edits you haven't synced: run `mise run sync` first.
- An edit to `world/`'s files reaches Studio only through `forge restart`. Rojo serves just the code, and its live sync couldn't set a MeshId, Terrain or a union anyway.
- Terrain is one binary file that git can't merge, so one person changes it at a time. When two branches both changed it, keep one side and redo the other's edit in Studio.
- A service lives in the code or the world, never both. To add one, such as `SoundService`, give it a project file and a folder like `Workspace`, and map it in `world/default.project.json`.
