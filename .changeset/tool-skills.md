---
"create-baseplate": minor
---

A game's skills now teach its tools, not a way to build a game. `add-feature` and `release` are gone, and `write-tests`, `build-ui` and `edit-world` keep what an agent can't find on its own: how r-engine differs from Roblox, how an end-to-end test boots the game (with `tests/e2e/coins.luau` as the one to copy), r-interface's options, and how the world's files sync. `AGENTS.md` drops its advice on structure (services and controllers, signals, Janitor, folders per area, rem sizes) and keeps what the check enforces. The check's convention rules are gone: `naming`, `specs`, `stories`, `e2e`, Luau's `startByName`, and the `rules` field of `.baseplate/project.json` with them (and the `-- no-spec:`-style markers). The check keeps what would break or never run: in TypeScript, a service or controller whose file name the entry scripts don't start still fails it.
