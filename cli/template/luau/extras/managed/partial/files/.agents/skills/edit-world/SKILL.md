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

## When Studio's tools aren't there

The MCP is the user's Studio, so you can't see or change the map without it: `list_roblox_studios` is missing from your tools (a search for "roblox studio" finds nothing), or it lists no place of theirs. Don't stop there, and don't make the map from game code instead (a script that creates parts when the game starts): the map belongs in the user's place.

1. Find out why: `mise run doctor` says whether Studio's MCP server is registered with your agent tool. If it isn't, ask the user to run `mise run install` (it changes their agent settings, so it is theirs to run) and restart you. If it is, ask them to open their place in Studio, switch on **Enable Studio as MCP server** (Assistant, then Manage MCP Servers) and restart you.
2. Go on with what doesn't need the map: the code, its tests and the UI. Write the code against tags and attributes (see Build), so it works with the map once it's there.
3. For the map itself, hand the user a script for Studio's Command Bar (View, then Command Bar) that builds it, written as Build says: one `Model` per piece, tagged, anchored, and run once. Say that you haven't run it and that Ctrl+Z undoes it, and name each tag and attribute the code looks for.
4. When you report back, say what the user still has to do (connect the MCP, or paste the script), and that you haven't seen the map or played the game.
