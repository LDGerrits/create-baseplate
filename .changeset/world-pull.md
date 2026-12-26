---
"create-baseplate": minor
---

`mise run world:pull <place ID>` brings a map that was built in a place on Roblox into `world/`, for games that keep the map in files. It also takes a `.rbxl` saved from Studio, which needs no key. The place's map replaces the one in the last commit, or, with `--base <commit>`, is merged with what changed since the commit the place came from. It says what it left out and what didn't survive the trip. It also warns when `world/` has commits newer than the place.

The publishing docs say how to roll back at once through Roblox's Version History, without waiting for CI.
