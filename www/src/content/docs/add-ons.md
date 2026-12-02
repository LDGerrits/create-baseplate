---
title: Add-ons
description: The UI library, the place layout, and the libraries and tools the CLI can add for state, player data, components and assets; what each wires in, and how to take it out.
---

The base game brings a UI library, networking, `t`, Janitor and Signal, and asks about libraries for state, data and components. The CLI first asks how the code's folders are laid out, then how many places and how much of the place Rojo manages. Then it shows the recommended setup, which you take in one answer or choose part by part. The recommended setup is each question's default: the UI (Vide in Luau, React in TypeScript), client state (Charm in Luau and with Vide, which Reflex doesn't support; Reflex in TypeScript with React), player data (ProfileStore in Luau, Lapis in TypeScript), components (Observers in Luau; none in TypeScript, whose starter needs no library for its tagged parts), and Asphalt when Rojo manages the whole place (with `--managed partial` you upload in Studio). State, player data, components and assets also take `none`, offered when you choose each part:

| Question | Flag | Choices |
| --- | --- | --- |
| Language | `--language` | `luau` (default), `typescript` (roblox-ts) |
| UI | `--ui` | `react` ([React](https://react.dev) for Roblox; TypeScript's default), `vide` ([Vide](https://github.com/centau/vide); Luau's default) |
| Layout | `--layout` | `rojo` (default), `rogen` |
| Places | `--places` | `single` (default), `multi` |
| Managed | `--managed` | `partial` (default), `full` |
| Client state | `--state` | `charm` ([Charm](https://github.com/littensy/charm); Luau's default), `reflex` ([Reflex](https://github.com/littensy/reflex); TypeScript's default; React only), `none` |
| Player data | `--data` | `profilestore` ([ProfileStore](https://github.com/MadStudioRoblox/ProfileStore); Luau's default), `lapis` ([Lapis](https://github.com/nezuo/lapis); TypeScript's default), `none` |
| Components | `--components` | `flamework` ([Flamework Components](https://flamework.fireboltofdeath.dev/docs/additional-modules/components); TypeScript only), `observers` ([Observers](https://sleitnick.github.io/RbxObservers/); Luau only, its default), `jecs` ([Jecs](https://github.com/Ukendio/jecs)), `none` (TypeScript's default: its starter's one tagged behaviour, the coin pickup, is a plain service) |
| Assets | `--assets` | `asphalt` ([Asphalt](https://github.com/jackTabsCode/asphalt); the default with `--managed full`), `none` (the default with `--managed partial`) |

```sh
pnpm create baseplate my-game --language typescript --state charm --data profilestore --components jecs
```

Each add-on arrives wired in and tested, with a section in the game's `AGENTS.md` that tells agents how to use it. CI creates games with each choice alone, every question answered together, and enough combinations that every two choices meet in some game. The CLI refuses only what can't work: Reflex with Vide, and a choice the language doesn't have (Flamework Components in a Luau game, Observers in a TypeScript one). [Folder layout](/layout/) lists the files each one adds.

To change an answer after the game is made, run `mise run add` in it: `mise run add -- --data profilestore` adds player data, `--data lapis` swaps it, `--data none` takes it out, as if the game had been created that way, keeping your own changes (see [the CLI](/cli/#changing-a-games-add-ons)). The game's shape (layout, places, managed) can't change that way. The steps below take an add-on out by hand.

## UI: Vide

`--ui vide` swaps React for [Vide](https://github.com/centau/vide), fine-grained reactivity without re-renders. The JSX settings in `tsconfig.json` and the `build-ui` skill, which shows how to mount a root, become Vide's; React, its hooks, Ripple, React DevTools and React's lint rules go. [UI](/ui/#vide) has the differences. Going back to React means changing those settings and the UI's code by hand: create a game without the flag and compare. A Luau game starts with Vide; `--ui react` gives it react-lua instead (see [below](#in-a-luau-game)).

## Layout: by feature or by side

`--layout rojo` (the default) uses Rojo's standard folders, the side first: `src/server`, `src/client` and `src/shared`, each mounted on its service by a `default.project.json` that you edit by hand, with the same four layers inside each (`src/server/features/shop/`, `src/client/features/shop/`). A file's path on disk is its path in the game, so instance paths, requires and tests read the same as in any Rojo project (the TypeScript skills' relative imports follow the layout), and the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts` are left alone, though where the map is in `world/` (`--managed full`) syncing Studio's edits back stops on one, since syncback would drop it. `--layout rogen` keeps each feature's `server/`, `client/` and `shared/` code together in one folder, which [Rogen](https://github.com/LDGerrits/rogen) places in the game from the folder names; the file's path on disk is then not its path in the game (`rogen where <file>` prints it). Several places (below) are always laid out by feature, so `--places multi` takes Rogen's layout: the prompt skips the question and says so, and `--layout rojo` with it is refused. A game made before the layout question has Rogen's, and `create-baseplate sync` keeps it.

## Places: several

`--places multi` lays the game out as [Rogen](https://github.com/LDGerrits/rogen) does for roblox-ts: shared code in `projects/common/src`, and a lobby and a game in `projects/`, each with its own entry scripts, world, end-to-end tests, Rogen config and `tsconfig.<place>.json`, plus a world they share in `projects/common/world` (see [the world](/world-and-studio/#several-places)). `mise run check` builds and tests every place; Studio commands name one: `mise run dev lobby`. The shared code starts with `platform/places/server/places.ts`, which sends players to another place by its name (`places.teleport([player], "lobby")`), looking its ID up in the experience, since each place has another ID in dev, stable and prod, and retrying a failed teleport as Roblox advises; each place's name in the experience must be its folder's name in `projects/`. The other add-ons follow it, so Asphalt writes its code into the shared code. There's no switch back; to move to one place, create a game without the flag and move the features into it.

## Managed: partial or full

By default, a game follows Roblox's [partially managed](https://create.roblox.com/docs/projects/rojo/partially-managed) workflow, which Roblox recommends for most teams and which works with Team Create. `--managed full` is Roblox's [fully managed](https://create.roblox.com/docs/projects/rojo/fully-managed) workflow: the map and lighting are files in `world/`, Studio's edits sync back into them, the game builds from git and `mise run publish` uploads the tested build; Team Create can't edit such a place. Partially managed: Studio owns the place and its world, and files hold only the code. The game has no `world/`, no `mise run sync`, no `edit-world` skill and no world types, and nothing publishes from the command line or CI: `mise run dev` serves the code, you connect the Rojo plugin in Studio to it, and you publish from Studio. Instances in the workspace aren't typed, so code reaches them with `WaitForChild` or `FindFirstChild` and checks what it finds. The check and the tests are the same, and run in a place made of the code alone. It combines with every other choice; with `--places multi`, each place is still a folder of code. To go from `partial` to `full`, create a game with `full` and move the code into it.

## State: Charm

`--state charm` adds [Charm](https://github.com/littensy/charm), whose signals hold client state: a controller owns its signals, and UI reads one with `useSignalState` from `@rbxts/react-charm` (with Vide, `@rbxts/vide-charm`). Packages: `@rbxts/charm` and its UI binding. With player data, the player's own copy is a signal from the start, `playerData` in `src/game/player-data/client/player-data-signal-controller.ts`, which its controller sets to each copy the server sends, so UI reads it with `useSignalState(playerData)`; without player data it adds no files, only its section of `AGENTS.md`.

To remove it, `mise run add -- --state none`, which takes out its packages, files and section and keeps your own changes.

## State: Reflex

`--state reflex` adds [Reflex](https://github.com/littensy/reflex), one store for the client made of a slice per game system. Controllers change it through its actions, and UI reads it with `useSelector` inside a `ReflexProvider`. Packages: `@rbxts/reflex`, `@rbxts/react-reflex`. With player data, the game starts with the store, `src/game/store/client/client-store.ts`, holding a `playerData` slice that `PlayerDataStoreController` fills with each copy the server sends, and the UI root inside a `ReflexProvider`, so a component reads the player's data with `useSelector(selectPlayerData)` or `useSelector(selectCoins)`. Without player data the game starts without the store, and its section of `AGENTS.md` shows how to write it with the first slice. Either way the section says where a value goes (a slice, a feature's controller, or a component's own state), and the `build-ui` skill shows a component reading the store. Reflex has no Vide binding, so a Vide game takes Charm by default.

To remove it, `mise run add -- --state none`, which takes out its files and the provider and keeps your own changes.

## Player data: ProfileStore

`--data profilestore` adds `PlayerDataService` in `src/game/player-data/server/`: it loads each player's data with [ProfileStore](https://github.com/MadStudioRoblox/ProfileStore) when they join and saves it when they leave, with session locking (another server taking the session kicks the player to rejoin). Other services use `get(userId)` and `update(userId, fn)`, and a service that sets something up for each player once their data has loaded implements `OnPlayerLoaded`, which runs for players who loaded before it started too. New fields go in `src/game/player-data/shared/player-data.ts`; `Reconcile` gives old saves the new defaults. The service reaches ProfileStore only through one small adapter, `server/game-storage.ts`, so the specs of the service, purchases and coins run on player data kept in memory (`MemoryStorage`), and a feature's spec builds the game's server systems with one call, `testGame()`, and the adapter's own spec on ProfileStore's mock store, which Studio uses too. What the client must not see, the purchase IDs, is saved beside the player's data (`SavedPlayerData`) and never sent. Package: `@rbxts/profile-store`; `main.server.ts` starts the service by its file name, and `main.client.ts` the controller.

Each player's client gets a copy of their own data, never another player's: the service sends it once it has loaded and after each change, at most once a frame, and `PlayerDataController` (`src/game/player-data/client/`) keeps it, with `get()`, a `changed` signal and `whenLoaded`, for the UI to read. The client never sends player data.

It also adds `PurchaseService` (`src/game/purchases/server/`), the game's one `ProcessReceipt`. A feature registers each developer product with a change of the buyer's data, `register(productId, (data) => ({ ...data, coins: data.coins + 100 }))`; the service grants each purchase once, keeping the latest 50 purchase IDs in the data, and tells Roblox it is granted only once a save that holds it has completed, so a crash or a failed save leaves Roblox to offer the receipt again. Beside it, `GamePassService` holds the game passes: a feature registers what a pass does, `register(passId, (player) => ...)`, which runs for each owner once their data has loaded and for a player who buys it in the game, and `owns(player, passId)` answers where it matters. The game ships no products of its own: their IDs are yours.

It starts the game with coins, which tie these together: `CoinsService` (`src/game/coins/server/`) adds what a player earns in play to their saved data, doubled for owners of a VIP game pass, and sells a coin pack as a developer product; `CoinPickupService` (`src/features/coin-pickup/`) gives coins for touching a part tagged `CoinPickup` (a fully managed game has one in `world/Workspace/CoinPickup.rbxm`); `DailyBonusService` (`src/features/daily-bonus/`) gives a daily bonus when the player asks, through one rate-limited remote, with the day checked on the server from a saved time, so even a game without a coin in its world earns on first play; and a HUD in the corner, built from the UI primitives, shows the coins with a button that opens the purchase prompt, and the bonus button counting down to the next. Components read the player's data with `usePlayerData()`, which reads the state library's copy when the game has one. Nothing is on sale until you put your product and pass IDs in `src/game/coins/shared/coins.ts`.

To remove it, `mise run add -- --data none`, which takes out player data, purchases and the coins, and keeps your own changes.

## Player data: Lapis

`--data lapis` adds the same `PlayerDataService`, `PlayerDataController` and `PurchaseService`, on [Lapis](https://github.com/nezuo/lapis): validated documents, with migrations for data saved before a field existed (the first adds the purchase IDs). Lapis rejects data `validate` doesn't accept. Only its adapter, `server/game-storage.ts`, with that adapter's spec and `seed-player-data.ts`, differs; Studio and its spec use `@rbxts/lapis-mockdatastore`, and that spec skips in an Open Cloud session, where Lapis doesn't move without physics. Packages: `@rbxts/lapis`, `@rbxts/lapis-mockdatastore`.

To remove it, `mise run add -- --data none`.

## Components: Flamework Components

`--components flamework` adds [Flamework Components](https://flamework.fireboltofdeath.dev/docs/additional-modules/components), classes that attach behaviour to tagged instances, and its section of `AGENTS.md`: when a component earns its place over a service with a `Janitor` per tagged instance (the coin pickup's pattern), and how to name and clean one up. It adds no files. Package: `@flamework/components`; `main.server.ts` and `main.client.ts` start a component by its file name.

To remove it, `mise run add -- --components none`.

## Components: Jecs

`--components jecs` adds [Jecs](https://github.com/Ukendio/jecs), an entity component system, and its section of `AGENTS.md`: one world for the game, and systems written as functions of the world and the time, so a spec runs one on its own world. It adds no files. Package: `@rbxts/jecs`.

To remove it, `mise run add -- --components none`.

## Assets: Asphalt

`--assets asphalt` adds [Asphalt](https://github.com/jackTabsCode/asphalt): files in `assets/` upload to Roblox with `mise run assets`, which writes their IDs to `src/game/assets/shared/assets.luau`, typed by `assets.d.ts`: `assets.icons.coin` for `assets/icons/coin.png`. You set who owns the uploads, your account or a group, in `asphalt.toml`, and the key `ASPHALT_API_KEY` in `.env`. `mise run check` fails while a file isn't uploaded, so a commit can't ship an asset the game can't load. Files: `asphalt.toml`, `assets/`; the tool in `mise.toml`; and, in the tooling, the `assets` task, its script `scripts/assets.ts` and a step in `check` and `ci`.

`mise run add -- --assets none` takes it out. By hand: delete `asphalt.toml`, `assets/` and the generated files, set `assets` to `none` in `.baseplate/project.json`'s `addOns` and run `create-baseplate sync`, which takes the task, its script and its check step out of the tooling; then delete the Asphalt line in `mise.toml` (and run `mise lock`), the key in `.env.example`, and the generated files' entries in `biome.json`, `eslint.config.ts` and `.gitignore`.


## In a Luau game

A [Luau game](/luau/) asks the same questions, with what Luau games use, and each choice does what its section above says, in Luau's files:

| Add-on | Packages (Wally) | Files |
| --- | --- | --- |
| `--managed partial` | | As in a TypeScript game: no `world/`, `sync` task, `edit-world` skill or publishing; the code alone is tested and typed |
| `--places multi` | | Rogen's Luau layout: `<place>.rogen.json` at the root, shared code in `projects/common/src`, each place in `projects/<place>/` (see [Luau games](/luau/#several-places)); `projects/common/src/platform/places/server/Places.luau`, which teleports players by place name, and its spec |
| `--ui react` | `jsdotlua/react`, `jsdotlua/react-roblox`, `littensy/react-ripple`, in place of Vide | React's `build-ui` skill (mounting a root, `CreateReactStory`) and UI section in `AGENTS.md`; the game starts without a UI |
| `--state charm` | `littensy/charm`, with `littensy/vide-charm` or `littensy/react-charm` | Charm's section in `AGENTS.md`: a controller keeps a signal, and the UI reads it |
| `--state reflex` | `littensy/reflex`, `littensy/react-reflex` (with `--ui react`) | Reflex's section in `AGENTS.md`: where a value goes, and the store to write with the first slice; the `build-ui` skill's example of a component reading it |
| `--data profilestore` | `lm-loleris/profilestore`, a server package | `src/game/playerdata/`: `shared/PlayerData.luau` and `PlayerDataNetwork.luau`, `server/PlayerDataService.luau`, which sends each player their data, `client/PlayerDataController.luau`, which holds the client's copy; `src/game/purchases/server/PurchaseService.luau`, the one `ProcessReceipt`; their specs and `tests/e2e/playerdata.luau` |
| `--data lapis` | `nezuo/lapis`, `nezuo/data-store-service-mock`, server packages | the same files, on Lapis |
| `--components observers` | `sleitnick/observers` | `src/features/spinner/server/`: `SpinnerService.luau`, which spins each part tagged `Spinner` with `Observers.observeTag`, and its spec; the world part and `tests/e2e/spinner.luau` |
| `--components jecs` | `ukendio/jecs` | `src/features/spinner/server/`: `SpinnerSystem.luau` and its spec, `SpinnerService.luau`; the world part and `tests/e2e/spinner.luau` |
| `--assets asphalt` | | `assets/`, `asphalt.toml`, `.baseplate/tooling/scripts/assets.ts`; uploads write `src/game/assets/shared/Assets.luau`, which luau-lsp types from its table |

A Luau add-on's packages are in `wally.toml`; to remove one, delete its lines there and run `mise run install`. The entry scripts start an add-on's services by name, so deleting its folder stops them. Flamework Components is a roblox-ts choice; Reflex needs `--ui react`.

## Removing an add-on

There's no command to remove one; the sections above list what each touches. Two things help:

- **See exactly what it changed.** Create two games with the same flags, one without the add-on, and compare them: `pnpm create baseplate /tmp/with --no-git --no-install --data lapis`, the same without `--data lapis`, then `diff -r /tmp/with /tmp/without`.
- **Finish the same way each time.** Delete the add-on's section in `AGENTS.md`, set its key under `addOns` in `.baseplate/project.json` to `none`, and run `mise run check`.
