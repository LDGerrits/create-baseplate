---
"create-baseplate": patch
---

A roblox-ts game saves what changed in a player's data in the frame they leave. The save missed it: a purchase or a coin from that moment was gone when they came back. In a game you already have, add `store.flush();` as the first line of `document.beforeClose` in `player-data-service.ts`.
