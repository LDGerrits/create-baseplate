---
"create-baseplate": patch
---

The check of a game whose Rojo project file is written by hand follows that file. Which side a file runs on comes from the folder the project file mounts it in, in both languages, so `src/backend` on ServerScriptService is checked as server code whatever it is called. The check's rules come in three tiers: the safety rules always run; the stack rules (remotes taken without Remo or Flamework's validators, DataStoreService by hand) run for a game that uses ProfileStore, Lapis, Remo or Flamework's networking, and for a starter game; the convention rules (layers, naming, startByName, specs, stories, e2e) run for a starter game, or in another project when `baseplate.rules` turns one on. Each step runs only when the game has what it needs, and a passing check lists the steps it didn't run and why, such as `not run: ui (no stories), test (no specs)`. Nothing changes for a game as created.
