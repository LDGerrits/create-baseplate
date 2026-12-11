---
"create-baseplate": minor
---

Creating a game asks less. The prompt no longer shows a recommended setup or asks about libraries: you get Vide, Charm and ProfileStore in Luau, or React, Reflex and Lapis in TypeScript, and a flag picks another. A new game no longer comes with Observers or Asphalt, since the starter uses neither; `--components observers` and `--assets asphalt` add them, as does `mise run add` later.

Adopting a project with a few problems in its source rules records them file by file, as it does for the type checker, instead of turning every rule off.
