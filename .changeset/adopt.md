---
"create-baseplate": minor
---

`create-baseplate adopt` adds Baseplate to a project that already exists: a Luau or roblox-ts game Rojo builds, or a Luau place saved in Studio, which Rojo's syncback turns into a Rojo project. It pins the project's tools in mise from its Rokit, Aftman or Foreman file (and the check fails when the two drift), gives it the same agent kit as an empty project, written from its own project file, and never writes over a file of the project's own: ours lands beside it as `<file>.baseplate-new`. The check steps that fail on the code the project already had are recorded as off, and `mise run doctor` lists them.
