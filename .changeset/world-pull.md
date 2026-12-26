---
"create-baseplate": minor
---

`mise run world:pull <link>` brings a map that was built in a place on Roblox into `world/`, for games that keep the map in files. Your agent does it when you give it the link. The first pull adds and updates, and deletes nothing. It remembers the place, so after that `mise run world:pull` brings in what was changed there since, merged with your own edits. It works with several building places, in games with several places, and with a `.rbxl` saved from Studio, which needs no key. Loose parts that share a name, which can't be files of their own, arrive in a folder.

The publishing docs say how to roll back at once through Roblox's Version History, without waiting for CI.
