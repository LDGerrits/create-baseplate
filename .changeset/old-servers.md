---
"create-baseplate": patch
---

A roblox-ts game no longer kicks players for data a newer server saved. Roblox keeps old servers running after you publish, so a player could join a new server, leave and join an old one, and see "Your data didn't load" once an update had added a saved field. The data check now accepts fields it doesn't know, and the game's notes tell agents to mark a migration that only adds a field `backwardsCompatible: true`, and to ask you to restart the old servers after publishing a migration that removes or changes one.
