---
"create-baseplate": minor
---

The check now catches two mistakes with Roblox's API that nothing reported before:

- Creating a deprecated class, such as `BodyVelocity`. The message names what to use instead. To use one on purpose, say why: `-- deprecated: <why>` on the line in Luau, an ESLint disable comment in roblox-ts.
- In Luau, setting a property that a script can only read, such as a `MeshPart`'s `MeshId` or a part's `Mass`.

Agents can make 3D models. The new `make-models` skill has them write a model as a three.js script, and `mise run model art/chest.mjs` builds it into a `.glb`, pictures it from four sides as Roblox draws it, and says what Roblox would refuse or leave out. It takes a `.glb` from Blender or elsewhere too. Nothing is uploaded: you import the file yourself, and the hook that guards Studio now also stops an agent's Luau that uploads an asset to your account.
