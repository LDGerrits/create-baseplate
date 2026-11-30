---
"create-baseplate": patch
---

A game's tasks for Baseplate's own commands (`check`, `test`, `dev`, `build` and the rest) now live in `.baseplate/tooling/tasks.toml`, which `mise.toml` includes, so `create-baseplate sync` updates them with the rest of the tooling; `mise.toml` keeps the tools, the environment and the game's own tasks, and a task of the same name there takes precedence. The tooling that Asphalt and a partially managed game used to bring is part of it, switched by what the game has. `sync` moves an older game's tasks out of `mise.toml` (a task the game changed stays), and takes out the tooling a game no longer needs.
