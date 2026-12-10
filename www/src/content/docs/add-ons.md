---
title: Add-ons
description: The UI library, the place layout, and the libraries and tools the CLI can add for state, player data, components and assets; what each wires in, and how to take it out.
---

The base game brings a UI library, networking, `t`, Janitor and Signal, and asks about libraries for state, data and components. The CLI first asks how many places the game has; the map lives in files and the code in Rojo's standard folders unless `--managed partial` or `--layout rogen` say otherwise, which the prompt doesn't ask. Then it shows the recommended setup, which you take in one answer or choose part by part. The recommended setup is each question's default: the UI (Vide in Luau, React in TypeScript), client state (Charm in Luau and with Vide, which Reflex doesn't support; Reflex in TypeScript with React), player data (ProfileStore in Luau, Lapis in TypeScript), components (Observers in Luau; none in TypeScript, whose starter needs no library for its tagged parts), and Asphalt (with `--managed partial` you upload in Studio, so none). State, player data, components and assets also take `none`, offered when you choose each part:

| Question | Flag | Choices |
| --- | --- | --- |
| Language | `--language` | `luau` (default), `typescript` (roblox-ts) |
| UI | `--ui` | `react` ([React](https://react.dev) for Roblox; TypeScript's default), `vide` ([Vide](https://github.com/centau/vide); Luau's default) |
| Layout | `--layout` | `rojo` (default), `rogen` |
| Places | `--places` | `single` (default), `multi` |
| Managed | `--managed` | `full` (default), `partial` |
| Client state | `--state` | `charm` ([Charm](https://github.com/littensy/charm); Luau's default), `reflex` ([Reflex](https://github.com/littensy/reflex); TypeScript's default; React only), `none` |
| Player data | `--data` | `profilestore` ([ProfileStore](https://github.com/MadStudioRoblox/ProfileStore); Luau's default), `lapis` ([Lapis](https://github.com/nezuo/lapis); TypeScript's default), `none` |
| Components | `--components` | `flamework` ([Flamework Components](https://flamework.fireboltofdeath.dev/docs/additional-modules/components); TypeScript only), `observers` ([Observers](https://sleitnick.github.io/RbxObservers/); Luau only, its default), `jecs` ([Jecs](https://github.com/Ukendio/jecs)), `none` (TypeScript's default: its starter's one tagged behaviour, the coin pickup, is a plain service) |
| Assets | `--assets` | `asphalt` ([Asphalt](https://github.com/jackTabsCode/asphalt); the default), `none` (the default with `--managed partial`) |

```sh
pnpm create baseplate my-game --language typescript --state charm --data profilestore --components jecs
```

Each add-on arrives wired in and tested, with a section in the game's `AGENTS.md` that tells agents how to use it. CI creates games with each choice alone, every question answered together, and enough combinations that every two choices meet in some game. The CLI refuses only what can't work: Reflex with Vide, and a choice the language doesn't have (Flamework Components in a Luau game, Observers in a TypeScript one). [Folder layout](/layout/) lists the files each one adds.

To change an answer after the game is made, run `mise run add` in it: `mise run add -- --data profilestore` adds player data, `--data lapis` swaps it, `--data none` takes it out, as if the game had been created that way, keeping your own changes (see [the CLI](/cli/#changing-a-games-add-ons)). The game's shape (layout, places, managed) can't change that way. The steps below take an add-on out by hand.

## UI: Vide

`--ui vide` swaps React for [Vide](https://github.com/centau/vide), fine-grained reactivity without re-renders. The JSX settings in `tsconfig.json` and the `build-ui` skill, which shows how to mount a root, become Vide's; React, its hooks and React's lint rules go. [UI](/ui/#vide) has the differences. Going back to React means changing those settings and the UI's code by hand: create a game without the flag and compare. A Luau game starts with Vide; `--ui react` gives it react-lua instead (see [below](#in-a-luau-game)).

## Layout: Rojo's folders or Rogen

`--layout rojo` (the default; the prompt doesn't ask) uses Rojo's standard folders, the side first: `src/server`, `src/client` and `src/shared`, each mounted on its service by a `default.project.json` that you edit by hand, with an area's folder inside each side (`src/server/shop/`, `src/client/shop/`). A file's path on disk is its path in the game, so instance paths, requires and tests read the same as in any Rojo project (the TypeScript skills' relative imports follow the layout), and the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts` are left alone, though where the map is in `world/` (`--managed full`) syncing Studio's edits back stops on one, since syncback would drop it. `--layout rogen` keeps each feature's `server/`, `client/` and `shared/` code together in one folder, which [Rogen](https://github.com/LDGerrits/rogen) places in the game from the folder names; the file's path on disk is then not its path in the game (`rogen where <file>` prints it). Several places (below) are always laid out by feature, so `--places multi` takes Rogen's layout: the prompt skips the question and says so, and `--layout rojo` with it is refused. A game made before the layout question has Rogen's, and `create-baseplate sync` keeps it.

## Places: several

`--places multi` lays the game out as [Rogen](https://github.com/LDGerrits/rogen) does for roblox-ts: shared code in `projects/common/src`, and a lobby and a game in `projects/`, each with its own entry scripts, world, end-to-end tests, Rogen config and `tsconfig.<place>.json`, plus a world they share in `projects/common/world` (see [the world](/world-and-studio/#several-places)). `mise run check` builds and tests every place; Studio commands name one: `mise run dev lobby`. The shared code starts with `places/server/places.ts`, which sends players to another place by its name (`places.teleport([player], "lobby")`), looking its ID up in the experience, since each place has another ID in dev, stable and prod, and retrying a failed teleport as Roblox advises; each place's name in the experience must be its folder's name in `projects/`. The other add-ons follow it, so Asphalt writes its code into the shared code. There's no switch back; to move to one place, create a game without the flag and move the features into it.

## Managed: full or partial

By default, a game follows Roblox's [fully managed](https://create.roblox.com/docs/projects/rojo/fully-managed) workflow: the map and lighting are files in `world/`, Studio's edits sync back into them, the game builds from git and `mise run publish` uploads the tested build. That is what lets an agent build the real place in its own worktree, open it and playtest it, and lets end-to-end tests run against the real map. Team Create can't edit such a place. `--managed partial`, which the prompt doesn't ask, is Roblox's [partially managed](https://create.roblox.com/docs/projects/rojo/partially-managed) workflow, for a team that builds together in Team Create: Studio owns the place and its world, and files hold only the code. The game has no `world/`, no `mise run sync`, no `edit-world` skill and no world types, and nothing publishes from the command line or CI: `mise run dev` serves the code, you connect the Rojo plugin in Studio to it, and you publish from Studio. Instances in the workspace aren't typed, so code reaches them with `WaitForChild` or `FindFirstChild` and checks what it finds. The check and the tests are the same, and run in a place made of the code alone, so a test that needs a part of the map makes its own. It combines with every other choice; with `--places multi`, each place is still a folder of code. To change it later, create a game with the other mode and move the code into it.

## State: Charm

`--state charm` adds [Charm](https://github.com/littensy/charm), whose signals hold the state the UI shows (controllers set them and keep none of their own), and UI reads one with `useAtom` from `@rbxts/react-charm` (with Vide, `@rbxts/vide-charm`). Packages: `@rbxts/charm`, its UI binding and `@rbxts/charm-sync`. With player data, the server keeps each player's data in a signal, and CharmSync sends each player their own copy into a client signal, as in littensy's fishing-minigame; without player data it adds no files, only its section of `AGENTS.md`.

To remove it, `mise run add -- --state none`, which takes out its packages, files and section and keeps your own changes.

## State: Reflex

`--state reflex` adds [Reflex](https://github.com/littensy/reflex), a store made of a slice per game system, read with `useSelector` inside a `ReflexProvider`. Packages: `@rbxts/reflex`, `@rbxts/react-reflex`. With player data, the server and every client hold the same slices (`src/shared/slices.ts`): the server changes its store, whose broadcaster sends each client the actions on its own player's data and every other slice's, as in littensy's slither and Christopher Buss's template, and the player's data is the `playerData` slice. Without player data the game starts without the store, and its section of `AGENTS.md` shows how to write it with the first slice. Reflex has no Vide binding, so a Vide game takes Charm by default.

To remove it, `mise run add -- --state none`, which takes out its files and the provider and keeps your own changes.

## Player data: ProfileStore

`--data profilestore` adds `PlayerDataService` (`src/player-data/server/player-data-service.ts`): it loads each player's data with [ProfileStore](https://github.com/MadStudioRoblox/ProfileStore) when they join and ends the session when they leave, with session locking (another server taking the session kicks the player to rejoin). The data's shape is `src/player-data/shared/player-data.ts`, where new fields go; `Reconcile` gives old saves the new defaults. Where the data lives follows the state library: in the store's `playerData` slice with Reflex, or a server signal with Charm, which a subscription writes to the save; without one, in the save itself, which other services change with `update(player, fn)`, and the leaderboard shows the coins. `CoinsService` gives every player a coin a minute, the game's one change to saved data, and with a state library a `Coins` component, with its story, shows them. Package: `@rbxts/profile-store`.

To remove it, `mise run add -- --data none`, which takes out player data and the coins, and keeps your own changes.

## Player data: Lapis

`--data lapis` adds the same, on [Lapis](https://github.com/nezuo/lapis): validated documents, with migrations for data saved before a field existed. The data's check, `isPlayerData`, and the collection's migrations (`PLAYER_DATA_COLLECTION`) sit beside its shape in `src/player-data/shared/player-data.ts`; Lapis rejects data the check doesn't accept, and a spec runs what the first version saved through the migrations, so a field added without one fails the tests (in a Luau game: `COLLECTION` and `PlayerData.spec.luau` in `src/shared/`). Studio uses `@rbxts/lapis-mockdatastore`. Packages: `@rbxts/lapis`, `@rbxts/lapis-mockdatastore`.

To remove it, `mise run add -- --data none`.

## Components: Flamework Components

`--components flamework` adds [Flamework Components](https://flamework.fireboltofdeath.dev/docs/additional-modules/components), classes that attach behaviour to tagged instances, and its section of `AGENTS.md`: when a component earns its place over a service with a `Janitor` per tagged instance, and how to name and clean one up. It adds no files. Package: `@flamework/components`; `runtime.server.ts` and `runtime.client.tsx` start a component by its file name.

To remove it, `mise run add -- --components none`.

## Components: Jecs

`--components jecs` adds [Jecs](https://github.com/Ukendio/jecs), an entity component system, and its section of `AGENTS.md`: one world for the game, and systems written as functions of the world and the time, so a spec runs one on its own world. It adds no files. Package: `@rbxts/jecs`.

To remove it, `mise run add -- --components none`.

## Assets: Asphalt

`--assets asphalt` adds [Asphalt](https://github.com/jackTabsCode/asphalt): files in `assets/` upload to Roblox with `mise run assets`, which writes their IDs to `src/assets/shared/assets.luau`, typed by `assets.d.ts`: `assets.icons.coin` for `assets/icons/coin.png`. You set who owns the uploads, your account or a group, in `asphalt.toml`, and the key `ASPHALT_API_KEY` in `.env`. `mise run check` fails while a file isn't uploaded, so a commit can't ship an asset the game can't load. Files: `asphalt.toml`, `assets/`; the tool in `mise.toml`; and, in the tooling, the `assets` task, its script `scripts/assets.ts` and a step in `check` and `ci`.

`mise run add -- --assets none` takes it out. By hand: delete `asphalt.toml`, `assets/` and the generated files, set `assets` to `none` in `.baseplate/project.json`'s `addOns` and run `create-baseplate sync`, which takes the task, its script and its check step out of the tooling; then delete the Asphalt line in `mise.toml` (and run `mise lock`), the key in `.env.example`, and the generated files' entries in `biome.json`, `eslint.config.ts` and `.gitignore`.


## In a Luau game

A [Luau game](/luau/) asks the same questions, with what Luau games use, and each choice does what its section above says, in Luau's files:

| Add-on | Packages (Wally) | Files |
| --- | --- | --- |
| `--managed partial` | | As in a TypeScript game: no `world/`, `sync` task, `edit-world` skill or publishing; the code alone is tested and typed |
| `--places multi` | | Rogen's Luau layout: `<place>.rogen.json` at the root, shared code in `projects/common/src`, each place in `projects/<place>/` (see [Luau games](/luau/#several-places)); `projects/common/src/server/Places.luau`, which teleports players by place name, and its spec |
| `--ui react` | `jsdotlua/react`, `jsdotlua/react-roblox`, in place of Vide | `src/client/`'s root and mount script, and `Rem.luau`, in react-lua; React's `build-ui` skill and UI section in `AGENTS.md` |
| `--state charm` | `littensy/charm`, `littensy/charm-sync`, with `littensy/vide-charm` or `littensy/react-charm` | Charm's section in `AGENTS.md`; with player data, the server's and client's `PlayerDataState.luau` signals and the scripts that sync them with CharmSync |
| `--state reflex` | `littensy/reflex`, `littensy/react-reflex` (with `--ui react`) | Reflex's section in `AGENTS.md`; with player data, `Slices.luau`, the server's store and its broadcaster, the client's, and `PlayerDataSlice.luau` |
| `--data profilestore` | `lm-loleris/profilestore`, a server package | `src/shared/PlayerData.luau`, the data's shape, and `src/server/PlayerData.server.luau`, the script that loads and saves it; `src/server/Coins.server.luau`, and, with a state library, `src/ui/client/Coins.luau` and its story |
| `--data lapis` | `nezuo/lapis`, `nezuo/data-store-service-mock`, server packages | the same files, on Lapis |
| `--components observers` | `sleitnick/observers` | Its section in `AGENTS.md` |
| `--components jecs` | `ukendio/jecs` | Its section in `AGENTS.md` |
| `--assets asphalt` | | `assets/`, `asphalt.toml`, `.baseplate/tooling/scripts/assets.ts`; uploads write `src/assets/shared/Assets.luau`, which luau-lsp types from its table |

A Luau add-on's packages are in `wally.toml`; to remove one, delete its lines there and run `mise run install`. Each system starts from a script of its own, so deleting its folder stops it. Flamework Components is a roblox-ts choice; Reflex needs `--ui react`.

## Removing an add-on

There's no command to remove one; the sections above list what each touches. Two things help:

- **See exactly what it changed.** Create two games with the same flags, one without the add-on, and compare them: `pnpm create baseplate /tmp/with --no-git --no-install --data lapis`, the same without `--data lapis`, then `diff -r /tmp/with /tmp/without`.
- **Finish the same way each time.** Delete the add-on's section in `AGENTS.md`, set its key under `addOns` in `.baseplate/project.json` to `none`, and run `mise run check`.
