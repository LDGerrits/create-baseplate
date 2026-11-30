---
"create-baseplate": patch
---

In a game whose map is in files (`--managed full`), syncing Studio's edits back now stops on a script kept only in Studio's `StarterPlayerScripts`, as it does elsewhere, instead of letting the next rebuild drop it; the scan no longer counts all of `StarterPlayer` as mapped. In a roblox-ts game in Rojo's layout, a sync run before `out/` exists compiles first, so it doesn't report everything under `ServerScriptService` and `StarterPlayerScripts` as unmapped. Run `create-baseplate sync` in a game to get both.
