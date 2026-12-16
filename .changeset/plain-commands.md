---
"create-baseplate": patch
---

Creating a game in a fresh clone replaces its `README.md`, `.gitignore` and `.gitattributes` only when git has them as they are, and keeps the folder's name as you typed it. Adopting a roblox-ts project without a lockfile installs it with its own package manager, and adopt exits with 1 when its install or check fails. Every message names a command you can run where you are: `mise run upgrade` inside a game, and `npx create-baseplate …` outside one. `setup` finishes adopted projects too, `sync` keeps `.claude/skills` however a clone has it, doctor no longer warns about what a tools-only project can't fix, and create checks for Node 22.12 or later.
