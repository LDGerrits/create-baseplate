---
"create-baseplate": minor
---

`--start empty` makes a Rojo project with the agent kit and none of the starter game: `src/server`, `src/client` and `src/shared` mounted in Rojo's standard layout, the check, the hooks and the skills that serve any Rojo project, and no libraries, tests or world. In a terminal the question comes right after the language, with the starter game first and the default; an empty project takes none of the add-on flags and asks none of their questions. `package.json` records `baseplate.start` (`starter` or `empty`; a game made before it is a starter), `--json` reports it, and `sync` keeps an empty project's agent files current. The starter's `AGENTS.md` is now written once and marked for the empty project's share of it, and `mise run where <file>` says where a file lands in the game.
