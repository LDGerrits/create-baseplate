---
"create-baseplate": minor
---

`mise run dev` ends by itself when you close Studio, after your last save is in `world/`. With `--managed partial` it keeps running, as your map is in a place of your own.

Games run on Node 26, and their tests on Jest 3.21 and jest-roblox 0.5: a failing spec in Roblox now shows its line in the TypeScript too. Luau games get Jest from `roblox/jest` in place of `jsdotlua/jest`.
