---
"create-baseplate": patch
---

`mise run play` now says what it left out of its pictures and why, such as a private asset Roblox won't send without a key, so a missing image no longer looks like a bug in the game. `ROBLOX_ASSET_DELIVERY_API_KEY` in `.env` reaches `play` and `ui` to have private assets drawn. On WSL, the world's built-in textures, such as decals, are now drawn too. The testing docs say when your agent plays and when you should.
