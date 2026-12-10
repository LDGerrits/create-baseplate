---
"create-baseplate": minor
---

Games no longer use Rogen. Code is in Rojo's standard folders, `src/server`, `src/client` and `src/shared`, mounted by a `default.project.json` you edit by hand, and an area (player data, coins, the UI's building blocks) is a folder in each side that has code for it. The `--layout` flag and its prompt are gone.

With `--places multi`, each place has its own `default.project.json`, which mounts the shared code in `projects/common/src` and the place's own as a child named `Place`.

To have a tool such as Rogen write the project file, give the game a `generate:before` task in `mise.toml`, which `mise run generate` runs first, and name the tool in `rbx-forge.config.ts`'s `rojoAlias`, which `mise run dev` now serves with. The FAQ has the steps.
