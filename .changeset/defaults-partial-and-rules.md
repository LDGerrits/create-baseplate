---
"create-baseplate": minor
---

A new game is partially managed by default, as Roblox recommends for most teams: Studio keeps the place and its world (which works with Team Create), and files hold the code. `--managed full` keeps the world in files, with Asphalt by default. The check's `specs`, `stories` and `e2e` rules are off until a game turns them on in `package.json` (`"baseplate": { "rules": { "specs": true } }`); the guard still stops an agent turning a rule off, including removing that `true`.
