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

A roblox-ts project has the same three folders, which `tsc` compiles to `out/` and `default.project.json` mounts from there, with `tsconfig.json`, `eslint.config.ts` and `biome.json` for the compiler, ESLint (which keeps each side's imports and Roblox services apart) and the formatter. Neither has a `wally.toml`, tests, `world/`, Rogen configs or a Renovate setup; add Wally, Jest and the rest when the project needs them, as `AGENTS.md` describes. `mise.lock` and, in roblox-ts, `pnpm-lock.yaml` are made by the install, not shipped. The record of how it started (`start` is `empty`) is `.baseplate/project.json`, and the kit's Node packages are in `.baseplate/tooling/package.json` with their own lockfile: a Luau project has no `package.json`, and a roblox-ts project's lists only its own.

## One place

A starter game puts its code in Rojo's standard folders (`--layout rojo`, the default), the side first. A Luau game's `src/`:

```
src/
  server/              each system's module and the script that starts it
    shop/              an area with several files: ShopService.luau, Shop.server.luau, ShopService.spec.luau
  client/              App.luau (the UI root) and Ui.client.luau, which mounts it
    ui/                the UI's building blocks and their stories
    shop/              ShopController.luau, ShopPanel.luau
  shared/
    shop/              ShopNetwork.luau
default.project.json   mounts src/server, src/client and src/shared on their services; written by hand, tracked
```

Beside `src/` are the same `tests/e2e/`, `world/` (not with `--managed partial`), `.agents/`, `.baseplate/` and `mise.toml` as in the Rogen layout below. A TypeScript game is the same with `.ts` files, compiled to `out/`, which `default.project.json` mounts. There is no `default.rogen.json` and no Rogen section in `AGENTS.md`; `--layout rogen` has both. Code sits directly in the side folders; an area with several files of its own is a folder of the same name in each side that has code for it, and the check refuses a `server`, `client` or `shared` folder inside a side.

`.baseplate/tooling/` holds Baseplate's tooling: the mise tasks (`tasks.toml`, which `mise.toml` includes), the scripts they run and the hooks' code. It isn't the game's to edit: the guard keeps agents out of it, `create-baseplate sync` replaces it whole with each version (Renovate's update of the `version` in `.baseplate/project.json` runs that sync), and `.gitattributes` marks it generated, so reviews collapse it. To change what a task does, define a task of the same name in `mise.toml`, which takes precedence over Baseplate's; the check's rules are switched in `.baseplate/project.json`'s `rules`. Its `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` are the kit's npm packages, installed into `node_modules` here, which git ignores.

### A folder per feature, with Rogen

`--layout rogen` keeps an area's `server/`, `client/` and `shared/` code together in one folder, which Rogen places in the game from the folder names; a game made with `--places multi` is laid out this way too. A TypeScript game:

```
src/
  server/              the entry script, which starts Flamework, and the services
  client/              the entry script, the UI root (app.tsx) and the controllers
  shared/              network events and types
  ui/client/           the UI's building blocks
  shop/                an area with several files of its own: server/, client/, shared/
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back (not with --managed partial)
.agents/               agents' skills, and the shim every agent tool's hooks call
.baseplate/            Baseplate's: its tooling (the tasks and their scripts, and the hooks' code), its docs and records
mise.toml, mise.lock   the pinned tools and their checksums, and the game's own tasks
```

A [Luau game](/luau/), with Rogen:

```
src/
  server/              each system's module and the script that starts it
  client/              the UI root and the script that mounts it, controllers
  shared/              remotes and types
  ui/client/           the UI's building blocks
  shop/                an area with several files of its own: server/, client/, shared/
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back (not with --managed partial)
wally.toml, wally.lock the Roblox packages
selene.toml, stylua.toml, .luaurc   lint, format and strict types
.agents/, .baseplate/, mise.toml   as in a TypeScript game
```

## Partially managed

With `--managed partial`, Studio owns the place and its world, and the files hold only the code. Compared with the layouts above, the game has no `world/` (and, in a TypeScript game, no `src/world.d.ts` or `.baseplate/tooling/scripts/world-types.ts`), no `mise run sync` and `mise run publish` tasks, no `.baseplate/tooling/scripts/publish.ts` and its test, `.baseplate/tooling/scripts/snapshot.ts` or `.github/workflows/publish.yml`, and no `edit-world` skill. It adds `.baseplate/tooling/scripts/dev.ts`, which `mise run dev` runs to serve the code to the Rojo plugin in Studio, and replaces `rbx-forge.config.ts`, `.baseplate/tooling/scripts/game-project.ts` and the `release` skill with versions for a place made of the code alone.

## Several places

With `--places multi`, laid out as [Rogen](https://github.com/LDGerrits/rogen) does for roblox-ts:

```
projects/
  common/src/            code every place shares: server/, client/, shared/ and areas' folders
  common/world/          the world every place shares: ReplicatedStorage/Assets, ServerStorage, MaterialService
  lobby/                 a place: default.rogen.json, src/ (its entry scripts and UI root), world/, tests/e2e/
  game/                  another place, laid out the same
tsconfig.<place>.json    compiles each place into out/<place>/
```

Below, `src/` is in `projects/common/src/` in a multi-place game, except the entry scripts and the UI root, which are each place's own; the shared code never imports a place, and `world/` and `tests/e2e/` are each place's, joined by the shared `projects/common/world/`.

## What each add-on adds

In a TypeScript game; a Luau game's are listed in [add-ons](/add-ons/#in-a-luau-game).

| Add-on | Files |
| --- | --- |
| `--ui vide` | Vide's packages and JSX settings in place of React's, the entry script, `mount`, `Layer` and rem in Vide, without React's providers, and its section of `AGENTS.md`. In a Luau game, Vide is the default, and `--ui react` swaps in react-lua's. |
| `--state charm` | Charm's packages and its section of `AGENTS.md`; with player data, in `src/player-data/`: `server/player-data-state.ts` (the server's signal), `shared/player-data-network.ts`, `client/player-data-state.ts` and `client/player-data-controller.ts`, which CharmSync keeps in step, and `client/use-player-data.ts`, what the UI reads. |
| `--state reflex` | Reflex's packages and its section of `AGENTS.md`; with player data, `src/shared/slices.ts`, `src/shared/store-network.ts`, the server's store with its broadcaster (`src/server/store.ts`) and the client's with its receiver (`src/client/store.ts`), `src/player-data/shared/player-data-slice.ts` with its spec, `src/player-data/client/use-player-data.ts`, what the UI reads, and the `ReflexProvider` in `src/client/providers.tsx`. |
| `--data profilestore`, `--data lapis` | `src/player-data/shared/player-data.ts` (the data's shape) and `src/player-data/server/player-data-service.ts`, which loads and saves it; the coins example, `src/coins/server/coins-service.ts` and, with a state library, `src/coins/client/coins.tsx` with its story, shown by `App`. |
| `--components flamework`, `--components jecs` | No files: the package and its section of `AGENTS.md`; with Flamework's, the entry scripts also start each `<name>-component.ts`. |
| `--assets asphalt` | `assets/`, `asphalt.toml`, `.baseplate/tooling/scripts/assets.ts`, and the generated `src/assets/shared/assets.luau` and `.d.ts` once you upload. |
