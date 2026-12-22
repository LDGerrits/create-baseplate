---
"create-baseplate": patch
---

`mise run dev` keeps going when Rojo crashes, as Rojo 7.7 does when a folder it serves is deleted, or renamed in a roblox-ts game. In a game whose map Studio keeps (`--managed partial`), Rojo starts again by itself on the same port, and a second game's `mise run dev` takes the next free port and says which, instead of stopping. Stopping it from outside, as an agent does with a background task, no longer leaves Rojo and the compiler running. In other games it says what happened and what to run.
