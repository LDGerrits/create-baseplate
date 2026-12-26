---
"create-baseplate": minor
---

`mise run render --model art/chest.mjs --studio` also shows a 3D model in Roblox Studio, without uploading it, and takes a picture of it there. The model stands above your map until Studio closes, so you can move it into place and look before you decide to import it. Saves and playtests leave it out.

The hook that guards Studio now also stops an agent's Luau that uploads an asset to your account.
