---
title: The starter and its shape
description: The libraries a starter game comes with, the two choices that change its shape (several places, the map in files or in Studio), and what each does.
---

A starter game comes with one set of libraries, chosen for it, so that nothing needs deciding before the first line of code, and so that an agent and its skills describe the code that is really there. The prompt asks one thing about the shape, whether the game has one place or several; `--managed` is a flag.

| Language | UI | Client state | Player data | Networking |
| --- | --- | --- | --- | --- |
| Luau | [Vide](https://github.com/centau/vide) | [Charm](https://github.com/littensy/charm) | [ProfileStore](https://github.com/MadStudioRoblox/ProfileStore) | [Remo](https://github.com/littensy/remo) |
| TypeScript | [React](https://react.dev) for Roblox | [Reflex](https://github.com/littensy/reflex) | [Lapis](https://github.com/nezuo/lapis) | Flamework networking |

Both also have `t`, Janitor and Signal. Each library arrives wired in and tested, with a section in the game's `AGENTS.md` that tells agents how to use it. There is no flag to swap one: a different library is a change to your code, which the check then holds to the same rules. An empty project (`--start empty`) has none of them.

| Question | Flag | Choices |
| --- | --- | --- |
| Language | `--language` | `luau` (default), `typescript` (roblox-ts) |
| Places | `--places` | `single` (default), `multi` |
| Managed | `--managed` | `full` (default), `partial` |

```sh
pnpm create baseplate my-game --language typescript --places multi
```

CI creates games with each choice alone and every two choices together.

## The coins example

Every starter has one feature to copy: players get a coin a minute. The server's `CoinsService` (`CoinsService.luau`, `coins-service.ts`) pays on a timer and a script starts it; a pure rule (`Payout` in Luau) has a spec; the client's `Coins` component shows the amount, with a story; and `tests/e2e/coins.luau` joins a player and waits a minute of simulated time for the coin. It is an example to copy or delete, not a structure the check requires.

## Layout: Rojo's folders

A game's code is in Rojo's standard folders, the side first: `src/server`, `src/client` and `src/shared`, each mounted on its service by a `default.project.json` that you edit by hand; a folder of your own inside a side (`src/server/shop/`) runs on that side. A file's path on disk is its path in the game, so instance paths, requires and tests read the same as in any Rojo project (the TypeScript skills' relative imports follow the layout), and the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts` are left alone, though where the map is in `world/` (`--managed full`) syncing Studio's edits back stops on one, since syncback would drop it.

## Places: several

`--places multi` puts the shared code in `projects/common/src` (with `server/`, `client/` and `shared/` as in one place) and a lobby and a game in `projects/`, each with its own entry scripts, world, end-to-end tests, a `default.project.json` that mounts the shared code and the place's own as a child named `Place` (`StarterPlayerScripts.Place`), and, in TypeScript, a `tsconfig.<place>.json`, plus a world they share in `projects/common/world` (see [the world](/world-and-studio/#several-places)). `mise run check` builds and tests every place; Studio commands name one: `mise run dev lobby`. The shared code starts with `places/server/places.ts`, which sends players to another place by its name (`places.teleport([player], "lobby")`), looking its ID up in the experience, since each place has another ID in dev, stable and prod, and retrying a failed teleport as Roblox advises; each place's name in the experience must be its folder's name in `projects/`. There's no switch back; to move to one place, create a game without the flag and move the features into it.

## Managed: full or partial

By default, a game follows Roblox's [fully managed](https://create.roblox.com/docs/projects/rojo/fully-managed) workflow: the map and lighting are files in `world/`, Studio's edits sync back into them, the game builds from git and `mise run publish` uploads the tested build. That is what lets an agent build the real place in its own worktree, open it and playtest it, and lets end-to-end tests run against the real map. Team Create can't edit such a place. `--managed partial`, which the prompt doesn't ask, is Roblox's [partially managed](https://create.roblox.com/docs/projects/rojo/partially-managed) workflow, for a team that builds together in Team Create: Studio owns the place and its world, and files hold only the code. The game has no `world/`, no `mise run save`, no `edit-world` skill and no world types, and nothing publishes from the command line or CI: `mise run dev` serves the code, you connect the Rojo plugin in Studio to it, and you publish from Studio. Instances in the workspace aren't typed, so code reaches them with `WaitForChild` or `FindFirstChild` and checks what it finds. The check and the tests are the same, and run in a place made of the code alone, so a test that needs a part of the map makes its own. It combines with every other choice; with `--places multi`, each place is still a folder of code. To change it later, create a game with the other mode and move the code into it.


## In a Luau game

A [Luau game](/luau/) asks the same questions, with what Luau games use:

| Choice | Files |
| --- | --- |
| `--managed partial` | As in a TypeScript game: no `world/`, `save` task, `edit-world` skill or publishing; the code alone is tested and typed |
| `--places multi` | Shared code in `projects/common/src`, each place in `projects/<place>/` with its own `default.project.json` (see [Luau games](/luau/#several-places)); `projects/common/src/server/Places.luau`, which teleports players by place name, and its spec |

A Luau game's packages are in `wally.toml`; to remove one, delete its lines there and run `mise run install`. Each system starts from a script of its own, so deleting its folder stops it.
