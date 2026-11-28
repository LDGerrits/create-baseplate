---
"create-baseplate": patch
---

Agents build the world in Studio through its MCP. The `edit-world` skill leads with building there (one Luau script per piece, undo, chunks for large builds, screenshots from set angles, generated or store assets only when asked), then syncing back into `world/`; a game whose map stays in Studio gets its own `edit-world`, which builds in the user's place. Syncback no longer writes an empty `SerializedOverrides` into every part. The guard blocks Studio's tools that change the skills on the user's Roblox account.
