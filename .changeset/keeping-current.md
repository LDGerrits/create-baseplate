---
"create-baseplate": minor
---

A game keeps up with Baseplate:

- `mise run add` (or `create-baseplate add`) adds, swaps or takes out an add-on after the game is made, as if it had been created with the new choice, keeping your changes.
- The tooling (the scripts the tasks run and the hooks' code) lives in `.baseplate/tooling/`, with its own npm packages and lockfile, so a Luau game has no `package.json`. `create-baseplate sync` replaces it whole, merges the new agent files into yours three ways, and sets the tools the tooling runs (Rojo, Lune, luau-lsp, ree, rur, ror, rbx-merge) to the versions it was built for; `create-baseplate upgrade` syncs, installs and checks. Biome comes from mise, one binary per machine.
- `mise run doc` reads this version's docs offline, from `.baseplate/docs`. Where Renovate doesn't run, `mise run doctor` and the agent say when a newer create-baseplate is out.
- `create-baseplate doctor` checks the machine and the game and prints the fix for each problem.
- A game's workflows read mise's version from `.agents/hooks/cloud-setup.sh --pin`. A game made before this keeps the version in its workflows, which sync doesn't change: replace each `version:` under `jdx/mise-action` with the template's step.
