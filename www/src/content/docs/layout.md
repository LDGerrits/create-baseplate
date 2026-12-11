---
title: Folder layout
description: What a created game holds, with one place or several, and what each add-on adds.
---

## An empty project

`--start empty` ([the CLI](/cli/#an-empty-project)) makes a Rojo project, in either language, with the agent kit and no starter game. A Luau project:

```
src/
  server/              ServerScriptService.Server: runs on the server
  client/              StarterPlayerScripts.Client: runs on each player's device
  shared/              ReplicatedStorage.Shared: both
default.project.json   maps those folders into the game; written by hand, tracked
stylua.toml, selene.toml, .luaurc   format, lint and strict types
.vscode/               luau-lsp's settings, which the check reads too
.agents/, .baseplate/, mise.toml   the skills, the tooling and its tasks, the pinned tools
```

A roblox-ts project has the same three folders, which `tsc` compiles to `out/` and `default.project.json` mounts from there, with `tsconfig.json`, `eslint.config.ts` and `biome.json` for the compiler, ESLint (which keeps each side's imports and Roblox services apart) and the formatter. Neither has a `wally.toml`, tests, `world/` or a Renovate setup; add Wally, Jest and the rest when the project needs them, as `AGENTS.md` describes. `mise.lock` and, in roblox-ts, `pnpm-lock.yaml` are made by the install, not shipped. The record of how it started (`start` is `empty`) is `.baseplate/project.json`, and the kit's Node packages are in `.baseplate/tooling/package.json` with their own lockfile: a Luau project has no `package.json`, and a roblox-ts project's lists only its own.

## One place

A starter game puts its code in Rojo's standard folders, the side first. A Luau game's `src/`:

```
src/
  server/              each system's module and the script that starts it
    playerdata/        an area with several files: PlayerData.server.luau, PlayerDataState.luau
    coins/             CoinsService.luau (pays on a timer), Coins.server.luau, which starts it, and Payout.luau, the rule it pays by, with its spec
  client/              App.luau (the UI root) and Ui.client.luau, which mounts it
    ui/                the UI's building blocks and their stories
    coins/             Coins.luau and its story
    playerdata/        PlayerData.client.luau, PlayerDataState.luau
  shared/
    playerdata/        PlayerData.luau, PlayerDataNetwork.luau
default.project.json   mounts src/server, src/client and src/shared on their services; written by hand, tracked
```

Beside `src/`, in either language:

```
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back (not with --managed partial)
wally.toml, wally.lock the Roblox packages (Luau)
selene.toml, stylua.toml, .luaurc   lint, format and strict types (Luau)
.agents/               agents' skills, and the shim every agent tool's hooks call
.baseplate/            Baseplate's: its tooling (the tasks and their scripts, and the hooks' code), its docs and records
mise.toml, mise.lock   the pinned tools and their checksums, and the game's own tasks
```

A TypeScript game is the same with `.ts` files, compiled to `out/`, which `default.project.json` mounts; its areas are `src/server/player-data/`, `src/client/player-data/` and `src/shared/player-data/`, and its UI's building blocks are in `src/client/ui/`. Code sits directly in the side folders; an area with several files of its own is a folder of the same name in each side that has code for it, and the check refuses a `server`, `client` or `shared` folder inside a side.

`.baseplate/tooling/` holds Baseplate's tooling: the mise tasks (`tasks.toml`, which `mise.toml` includes), the scripts they run and the hooks' code. It isn't the game's to edit: the guard keeps agents out of it, `create-baseplate sync` replaces it whole with each version (Renovate's update of the `version` in `.baseplate/project.json` runs that sync), and `.gitattributes` marks it generated, so reviews collapse it. To change what a task does, define a task of the same name in `mise.toml`, which takes precedence over Baseplate's (the hooks still run Baseplate's check, and your `check` or `ci` after it); the check's rules are switched in `.baseplate/project.json`'s `rules`. Its `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` are the kit's npm packages, installed into `node_modules` here, which git ignores.

## Partially managed

With `--managed partial`, Studio owns the place and its world, and the files hold only the code. Compared with the layout above, the game has no `world/` (and, in a TypeScript game, no `src/world.d.ts` or `.baseplate/tooling/scripts/world-types.ts`), no `mise run save` and `mise run publish` tasks, no `.baseplate/tooling/scripts/publish.ts` and its test, `.baseplate/tooling/scripts/snapshot.ts` or `.github/workflows/publish.yml`, and no `edit-world` skill. It adds `.baseplate/tooling/scripts/dev.ts`, which `mise run dev` runs to serve the code to the Rojo plugin in Studio, and replaces `rbx-forge.config.ts`, `.baseplate/tooling/scripts/game-project.ts` and the `release` skill with versions for a place made of the code alone.

## Several places

With `--places multi`:

```
projects/
  common/src/            code every place shares: server/, client/, shared/ and areas' folders
  common/world/          the world every place shares: ReplicatedStorage/Assets, ServerStorage, MaterialService
  lobby/                 a place: default.project.json, src/ (its entry scripts and UI root), world/, tests/e2e/
  game/                  another place, laid out the same
tsconfig.<place>.json    compiles each place into out/<place>/
```

Each place's `default.project.json` is written by hand. It mounts `projects/common/src/server`, `client` and `shared` (a TypeScript game's compiled `out/<place>/common/src/...`) on `ServerScriptService`, `StarterPlayer.StarterPlayerScripts` and `ReplicatedStorage`, and the place's own `src/<side>` as a child named `Place` of each, so a place's `app.tsx` is `StarterPlayerScripts.Place.app`. Below, `src/` is in `projects/common/src/` in a multi-place game, except the entry scripts and the UI root, which are each place's own; the shared code never imports a place, and `world/` and `tests/e2e/` are each place's, joined by the shared `projects/common/world/`.

## What each add-on adds

In a TypeScript game; a Luau game's are listed in [add-ons](/add-ons/#in-a-luau-game).

| Add-on | Files |
| --- | --- |
| `--ui vide` | Vide's packages and JSX settings in place of React's, the entry script, `mount`, `Layer` and rem in Vide, without React's providers, and its section of `AGENTS.md`. In a Luau game, Vide is the default, and `--ui react` swaps in react-lua's. |
| `--state charm` | Charm's packages and its section of `AGENTS.md`; with player data, in `src/server/player-data/player-data-state.ts` (the server's signal), `src/shared/player-data/player-data-network.ts`, `src/client/player-data/player-data-state.ts` and `src/client/player-data/player-data-controller.ts`, which CharmSync keeps in step, and `src/client/player-data/use-player-data.ts`, what the UI reads. |
| `--state reflex` | Reflex's packages and its section of `AGENTS.md`; with player data, `src/shared/slices.ts`, `src/shared/store-network.ts`, the server's store with its broadcaster (`src/server/store.ts`) and the client's with its receiver (`src/client/store.ts`), `src/shared/player-data/player-data-slice.ts` with its spec, `src/client/player-data/use-player-data.ts`, what the UI reads, and the `ReflexProvider` in `src/client/providers.tsx`. |
| `--data profilestore`, `--data lapis` | `src/shared/player-data/player-data.ts` (the data's shape) and `src/server/player-data/player-data-service.ts`, which loads and saves it; the coins example, `src/server/coins/coins-service.ts`, its end-to-end test `tests/e2e/coins.luau` and, with a state library, `src/client/coins/coins.tsx` with its story, shown by `App`. |
| `--components flamework`, `--components jecs` | No files: the package and its section of `AGENTS.md`; with Flamework's, the entry scripts also start each `<name>-component.ts`. |
| `--assets asphalt` | `assets/`, `asphalt.toml`, `.baseplate/tooling/scripts/assets.ts`, and the generated `src/shared/assets/assets.luau` and `.d.ts` once you upload. |
