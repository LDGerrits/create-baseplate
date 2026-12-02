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

A starter game puts its code in Rojo's standard folders (`--layout rojo`, the default), the side first, with the four layers inside each. A Luau game's `src/`:

```
src/
  server/
    app/               entry scripts: start the services
    features/shop/     ShopService.luau, ShopService.spec.luau
    game/              the always-on systems
    platform/          game-agnostic code
  client/
    app/               entry scripts and the UI root
    features/shop/     ShopController.luau
    platform/ui/       UI primitives and their stories
  shared/
    features/shop/     ShopNetwork.luau
    platform/loader/   the module loader
default.project.json   mounts src/server, src/client and src/shared on their services; written by hand, tracked
```

Beside `src/` are the same `tests/e2e/`, `world/` (not with `--managed partial`), `.agents/`, `.baseplate/` and `mise.toml` as in the by-feature layout below. A TypeScript game is the same with `.ts` files, compiled to `out/`, which `default.project.json` mounts. There is no `default.rogen.json` and no Rogen section in `AGENTS.md`; `--layout rogen` has both. Each feature is a folder of the same name in each side that has code for it, and the check refuses a `server`, `client` or `shared` folder inside a side.

`.baseplate/tooling/` holds Baseplate's tooling: the mise tasks (`tasks.toml`, which `mise.toml` includes), the scripts they run and the hooks' code. It isn't the game's to edit: the guard keeps agents out of it, `create-baseplate sync` replaces it whole with each version (Renovate's update of the `version` in `.baseplate/project.json` runs that sync), and `.gitattributes` marks it generated, so reviews collapse it. To change what a task does, define a task of the same name in `mise.toml`, which takes precedence over Baseplate's; the check's rules are switched in `.baseplate/project.json`'s `rules`. Its `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` are the kit's npm packages, installed into `node_modules` here, which git ignores.

### By feature, with Rogen

`--layout rogen` keeps each feature's `server/`, `client/` and `shared/` code together in one folder, which Rogen places in the game from the folder names; a game made with `--places multi` is laid out this way too. A TypeScript game:

```
src/
  app/                 entry scripts: start Flamework
  features/            one folder per feature
  game/                the always-on systems features build on, one folder each
  platform/            game-agnostic code that would move unchanged to another game
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back (not with --managed partial)
.agents/               agents' skills, and the shim every agent tool's hooks call
.baseplate/            Baseplate's: its tooling (the tasks and their scripts, and the hooks' code), its docs and records
mise.toml, mise.lock   the pinned tools and their checksums, and the game's own tasks
```

A [Luau game](/luau/), by feature:

```
src/
  app/                 entry scripts: start the services and controllers
  features/            one folder per feature
  game/                the always-on systems features build on, one folder each
  platform/            game-agnostic code that would move unchanged to another game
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
  common/src/            code every place shares: features/, game/ and platform/
  common/world/          the world every place shares: ReplicatedStorage/Assets, ServerStorage, MaterialService
  lobby/                 a place: default.rogen.json, src/app (its entry scripts), world/, tests/e2e/
  game/                  another place, laid out the same
tsconfig.<place>.json    compiles each place into out/<place>/
```

Below, `src/features/`, `src/game/` and `src/platform/` are in `projects/common/src/` in a multi-place game; the shared code never imports a place, and `app/` is each place's own, and `world/` and `tests/e2e/` are each place's, joined by the shared `projects/common/world/`.

## What each add-on adds

In a TypeScript game; a Luau game's are listed in [add-ons](/add-ons/#in-a-luau-game).

| Add-on | Files |
| --- | --- |
| `--ui vide` | No files: Vide's packages and JSX settings in place of React's, and its section of `AGENTS.md`. In a Luau game, Vide is the default, and `--ui react` swaps in react-lua's packages, `build-ui` skill and section. |
| `--state charm` | Charm's packages and its section of `AGENTS.md`; with player data, `src/game/player-data/client/player-data-signal-controller.ts` and its spec, and `use-player-data.ts` reading that signal. |
| `--state reflex` | Reflex's packages and its section of `AGENTS.md`; with player data, the store (`src/game/store/client/client-store.ts`), `src/game/player-data/client/player-data-slice.ts`, `player-data-store-controller.ts` and its spec, and `use-player-data.ts` reading the slice. |
| `--data profilestore`, `--data lapis` | `src/game/player-data/`: `shared/player-data.ts` (the data's shape) and `shared/player-data-network.ts`, `server/player-data-service.ts`, `server/player-data-sender.ts` and `client/player-data-controller.ts`, each with its spec, `server/game-storage.ts` (the library's adapter, with its spec and `seed-player-data.ts`), `server/player-data-storage.ts`, `server/saved-player-data.ts` and `server/memory-storage.ts`; `src/game/purchases/server/`: `purchase-service.ts` and `game-pass-service.ts`, with their specs; `src/game/testing/server/test-game.ts` (the game's server systems wired in memory, for specs); `src/game/coins/`: `server/coins-service.ts` and its spec, `shared/coins.ts`, `client/coins-hud.tsx` with its story and `client/coins-screen.tsx`; `src/features/coin-pickup/server/coin-pickup-service.ts` with its spec and engine spec; `src/features/daily-bonus/`: `shared/daily-bonus.ts` and `daily-bonus-network.ts`, `server/daily-bonus-service.ts` and its spec, `client/daily-bonus-controller.ts`, `daily-bonus-button.tsx` with its story and `daily-bonus-screen.tsx`, and `tests/e2e/daily-bonus.luau`; `client/use-player-data.ts`; `world/Workspace/CoinPickup.rbxm`; `tests/e2e/player-data.luau`. |
| `--components flamework`, `--components jecs` | No files: the package and its section of `AGENTS.md`. |
| `--assets asphalt` | `assets/`, `asphalt.toml`, `.baseplate/tooling/scripts/assets.ts`, and the generated `src/game/assets/shared/assets.luau` and `.d.ts` once you upload. |
