---
name: edit-world
description: Build, change or inspect the game's world, the map, lighting and placed models, in the user's place in Roblox Studio through its MCP. Use when building a map, a level or a model, adding or moving parts, changing lighting, or asked what the map looks like.
---

# Edit the world

The world, the map, lighting and placed models, is in the user's place in Studio, not in this repo: Rojo syncs only the code into it. You build in that Studio through its MCP, and the user saves and publishes it.

## Build in the user's Studio

1. The user opens their place in Studio, with **Enable Studio as MCP server** switched on in the Assistant's MCP settings. If the code should run in it too, `mise run dev` serves it and the user connects the Rojo plugin.
2. Call `list_roblox_studios` and pick the user's place by its `name` and `placeId`; a Studio forge opened (a place of the code alone) has no map. Use that one's `id` in every call, and say which place you changed when you report back.
3. Build (below), and look at what you built.
4. Leave saving to the user unless they asked you to save: `save_place` on a place from Roblox makes a new version in its history. Never publish.

### Build

- **One `execute_luau` call per piece**, with `datamodel_type` `Edit`: a script that makes a whole platform run, room or row of trees, not a call per part. Put each piece in a `Model` named for what it is, under `Workspace` (or a folder of related models), and name the parts that matter.
- **Undo:** each `execute_luau` call is one step in Studio's history, so `game:GetService("ChangeHistoryService"):Undo()` in the next call takes back the last one. Before a large change, ask the user to save, so they can go back to it.
- **Many instances** (a few hundred and up): build in chunks of up to about 1000, each in a container that isn't parented yet; parent the chunk, then `task.wait()` once before the next. Studio is frozen until the script yields, and the MCP connection can drop.
- **What code reacts to** (lava, checkpoints, doors) gets a tag (`CollectionService:AddTag`) rather than a special name, as the game's components look for tags. The code can't see the map's instances at compile time, so it finds them by tag or with `WaitForChild`.
- **Assets made by AI or taken from the store** (`generate_scene`, `generate_procedural_model`, `generate_mesh`, `generate_material`, `generate_texture`, `insert_asset`): only when the user asked for them, since each uploads a permanent asset to their account or puts someone else's in the game. Start the generation tools with `async` `true` and wait with `wait_job_finished` when you need the result.

### Look at it

- `screen_capture` with a `capture_id`, a `camera_position` and a `look_at_position`, from two or three angles that frame what you built; if it times out, try once more. Take a few pictures, not a series: each one is large in your context.
- `search_game_tree` and `inspect_instance` list what's there and its properties, without running code.
- For a course or anything players move through, playtest it with the `drive-studio` skill.
