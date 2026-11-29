---
"create-baseplate": patch
---

The world's Studio loop no longer loses or reverts work silently:

- `world/` maps `ReplicatedStorage.Assets`, `ServerStorage`, `StarterGui`, `StarterPack`, `StarterPlayer`, `SoundService`, `Teams` and `MaterialService` as well as `Workspace` and `Lighting`, so assets kept there survive a sync and a rebuild. `game.project.json` merges the code's project file and the world node by node, so a service can hold the code's packages and the world's assets, and says which node clashes when they can't.
- `mise run sync` stops, and lists them, when the saved place holds instances neither the code nor `world/` maps, which syncback would drop.
- A sync from a place built before a pull or branch switch no longer deletes the files the pull brought: syncback refuses when `world/` changed since the place was built.
- `mise run dev` syncs back what you saved in Studio and didn't sync before it rebuilds the place, as the README said it did, and stops, saying why, when it can't.
- Syncback ignores the `ExplorerIconContent` and `ScriptGuid` Studio writes into every file, and the TypeScript world types no longer fail on a world of tens of thousands of instances.
- `Workspace` streams (`StreamingEnabled`) in a new game; AGENTS.md and the `edit-world` skill say client code waits for world instances, and server code indexes them directly.
