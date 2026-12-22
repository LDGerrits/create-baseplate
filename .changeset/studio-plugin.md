---
"create-baseplate": patch
---

An outdated Rojo plugin in Studio is named for what it is. `mise run doctor` compares its version with the game's Rojo and gives the command that replaces it, where it used to say all was well, and `mise run studio` and `mise run dev` point there. When `mise run studio` fails, it ends what it had started; before, the session kept compiling in the background and `mise run studio:stop` refused to end it.
