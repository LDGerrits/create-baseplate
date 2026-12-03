---
"create-baseplate": patch
---

The tooling scripts that differed between a Luau and a TypeScript game only in a few lines are one script now, which reads the game's language: setting up the language server, `mise run ui`, `mise run assets` and the per-place steps. They behave as before.
