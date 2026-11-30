---
"create-baseplate": patch
---

A created game's tooling now reads where its code is from the Rojo project file, and runs Rogen only when the game has a Rogen config. Nothing changes for a game as created; a game whose `default.project.json` is written by hand can now edit it, and the check, `mise run generate` and `mise run dev` no longer call Rogen for it.
