---
"create-baseplate": minor
---

Games no longer use Rogen. Code is in Rojo's standard folders, `src/server`, `src/client` and `src/shared`, mounted by a `default.project.json` you edit by hand, and an area (player data, coins, the UI's building blocks) is a folder in each side that has code for it. The `--layout` flag and its prompt are gone.

With `--places multi`, each place has its own `default.project.json`, which mounts the shared code in `projects/common/src` and the place's own as a child named `Place`.

`create-baseplate sync` in a game made with Rogen keeps syncing the agent files and the tooling and says that its `*.rogen.json` is no longer supported; it doesn't move the code. `create-baseplate add` stops with the same message.
