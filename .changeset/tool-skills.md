---
"create-baseplate": minor
---

A game's skills now teach its tools, not a way to build a game. `add-feature` and `release` are gone, and `write-tests`, `build-ui` and `edit-world` keep what an agent can't find on its own: how ree differs from Roblox, how an end-to-end test boots the game (with `tests/e2e/coins.luau` as the one to copy), rur's options, and how the world's files sync. `AGENTS.md` drops its advice on structure (services and controllers, signals, Janitor, folders per area, rem sizes) and keeps what the check enforces. The check's conventions, `naming` and `startByName` among them, are off in every game until `.baseplate/project.json` turns one on.
