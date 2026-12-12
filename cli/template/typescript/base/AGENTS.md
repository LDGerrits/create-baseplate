# my-game

A Roblox game in TypeScript: roblox-ts compiled by Sloptor, placed in the game by Rojo, with Flamework for services and controllers and React for the UI. The code runs as Luau, not JavaScript (see roblox-ts is not JavaScript).

Read this file on its own: printed with other files in one command, it is cut off in the middle.

## Look it up, don't recall it
<!-- kit -->

What you remember of roblox-ts, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `node_modules/@rbxts/types/include/generated/None.d.ts` for the class or member. Each has a doc comment and a `create.roblox.com` link; add `.md` to that link for the page as Markdown. Start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- roblox-ts's own types (`Promise`, arrays, maps): `node_modules/@rbxts/compiler-types/types/`.
- Flamework: the `.d.ts` files in `node_modules/@flamework/core/out/` and `node_modules/@flamework/networking/out/` (events, functions, middleware). <!-- when: starter=true -->
- React: `node_modules/@rbxts/react/README.md` (how React Lua differs) and `src/index.d.ts`; its hooks in `node_modules/@rbxts/pretty-react-hooks/README.md`. <!-- when: starter=true -->
- Any other package: its `README.md` and `.d.ts` files in `node_modules/<name>/`.
- Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

Before you change something, look at what's there: the code that calls it, and where it lands (`mise run where <path>`). <!-- when: starter=false -->
Before you change something, look at what's there: the code that calls it, where it lands (`mise run where <path>`), and for the map its file in `world/`. <!-- when: starter=true -->

Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats, compiles, lints (applying the fixes ESLint can make), builds the place, starts the game and fails on an error in its first seconds, and runs the tests and renders the UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats, compiles, lints (applying the fixes ESLint can make), builds the place, starts the game and fails on an error in its first seconds, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- **Play what you changed before you say it works.** `mise run play` runs the game offline, its server and one player, and saves a picture of the screen: look at it. Tell it what to do, one action each: `mise run play "wait 5" "key W 2" "click Buy" "shot shop" "server return #game.Players:GetPlayers()"` (`--help` lists them; a game with several places takes the place's name first). It takes seconds and needs no Studio. Walking into a part doesn't fire the server's `Touched` there; the action `"touch Coin"` does. When the user flagged a moment while playing ("look at my flag"), `mise run play --flag` shows their screen and note and puts you back there: your actions go on from that moment, and running it again after a fix shows whether it's gone.
- For one question, narrower commands answer sooner: `mise run compile` for type errors, `mise run test shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui --filter <name>` for one story's picture. They print only their own result: the packages, generated files and compiling they need first run silently, and show their output only when they fail. <!-- when: starter=true -->
- For one question, a narrower command answers sooner: `mise run compile` for type errors. It prints only its own result: the packages, generated files and compiling it needs first run silently, and show their output only when they fail. <!-- when: starter=false -->
- Some of the check's rules are this template's conventions, each named in its failure: `naming` and `startByName` are on; `specs`, `stories` and `e2e` are off until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Follow the ones that are on, and don't turn one off yourself (a hook stops it): fix what it reports, or ask the user. A spec for each service and a story for each component are how this game is tested either way. The safety rules are always on. <!-- when: starter=true -->
- The check's safety rules, such as which side code runs on, are always on; its conventions are off here until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Don't turn one on or off yourself (a hook stops it): fix what the check reports, or ask the user. <!-- when: starter=false -->
- The project's tools come from mise: `forge`, `ror`, `ree`, `rojo`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rojo --help`, and so on for the commands below and in the skills. <!-- when: starter=true -->
- The project's tools come from mise: `forge`, `rojo`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rojo --help`, and so on for the commands below and in the skills. <!-- when: starter=false -->
- When a tool is missing, a task won't start or something in the setup looks broken, run `mise run doctor` before anything else: it checks the tools, packages, generated files, commit hook, `.env` keys and Studio, and prints the command that fixes each problem (`--json` for tools).
- The tasks run Baseplate's tooling, in `.baseplate/tooling/` (its scripts, and the hooks' code). Read it when a check's message isn't enough, but don't change it: a hook stops edits there, and `create-baseplate sync` replaces it whole. To change what the game checks, ask the user: the rules are in `.baseplate/project.json`'s `rules`, and a task can be overridden in `mise.toml`.
- `mise run dev` compiles on save, opens the user's Studio on the world and syncs the code into it. <!-- when: managed=full -->
- `mise run dev` compiles on save and serves the code to Studio, where the user connects Rojo's plugin. <!-- when: managed=partial -->

## Skills
<!-- kit -->

Before the work a skill covers, read it: `.agents/skills/<name>/SKILL.md`.

- `add-feature`: a new mechanic, system or screen (a shop, a quest, a daily reward). <!-- when: starter=true -->
- `write-tests`: a spec, an end-to-end test or an engine spec, or a test that fails. <!-- when: starter=true -->
- `write-tests`: a spec, or a test that fails. <!-- when: starter=false, jestSpecs=true -->
- `build-ui`: a component, a screen or the UI root; restyling; UI that looks wrong. <!-- when: starter=true -->
- `edit-world`: the map, lighting or placed models in `world/`: building them in Studio through its MCP, looking at them, syncing Studio's edits back.
- `drive-studio`: playing the game in real Studio: characters, physics, its output, a screenshot.
- `release`: preparing a release or a publish.
- `upgrade`: a Renovate update, a `*.baseplate-new` file, a failing `agent-files` check, a tool or package update. <!-- when: starter=true -->
- `upgrade`: a `*.baseplate-new` file, a failing `agent-files` check, a tool or package update. <!-- when: starter=false -->

## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, compiled to `out/` and mounted by Rojo on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`.
- `src/shared/`: both: `ReplicatedStorage.shared`. It can't import `src/server/` or `src/client/` code; ESLint enforces the sides.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`.

- `src/server/runtime.server.ts` starts every Flamework service in a file named `<name>-service.ts` anywhere in `src/server/`, and `src/client/runtime.client.tsx` every controller in `src/client/` named `<name>-controller.ts`, then mounts the UI. Their `Flamework.addPathsGlob` patterns find them by file name, so a new one starts without being imported.
- `src/client/app.tsx` is the UI root: the screens, in their layers. `src/client/providers.tsx` wraps it in what every screen reads.

The game's own code sits in the side folders directly. An area of the game with several files of its own gets a folder in each side that has code for it: a shop would be `src/server/shop/`, `src/client/shop/` (its screens too) and `src/shared/shop/`. `src/client/ui/` holds the UI's building blocks, which know nothing of the game. Keep a file flat until its area needs that; a `server`, `client` or `shared` folder inside a side folder is refused. Name each file after what it holds: `inventory-service.ts`.

Code meets in two ways. Import directly by default: a feature imports the service it needs. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, a `Signal` from `@rbxutil/signal`: `readonly changed = new Signal<[player: Player, coins: number]>();`. Never a string-keyed event bus.

## Server and client

- **Never trust the client.** Clients ask; services decide. Check every request on the server: rate limits, ownership, cost, distance, cooldowns. Flamework checks the types of remote arguments, not whether the request is allowed. Limit how often each client-to-server remote may come with middleware; the `add-feature` skill has a `rateLimit` to add with the game's first request.
- **Services decide.** A service holds its system's rules, as methods a spec can call, and owns the state they change: other code calls its methods. Depend on another service through the constructor: `constructor(private readonly shop: ShopService) {}`. Where the game has a state library (the State section of this file), that holds the state, and a service changes it through the library: a slice's actions, or a signal's setter.
- **Controllers run the client side.** A controller handles input and the server's events. Where the game has a state library, it puts there what the UI shows and keeps none of it; without one, it keeps what the UI shows, and the UI subscribes to it.
- **Clean up what you start.** What lives as long as something else (a tagged part, a player, a round) goes in a `Janitor` from `@rbxts/janitor`: its connections, the threads `task.delay` returns, the instances it made. Destroy the Janitor when that thing ends. Connections to an instance end when it is destroyed.

## Tests

`mise run test` runs them offline in ree, an emulated Roblox engine, in a few seconds. Pick the kind by what you test:

- A service's rules and decisions: a spec, `<name>.spec.ts` beside the code. Pass time in as a parameter (`now`, see `.agents/skills/write-tests/SKILL.md` for which clock) so the spec doesn't wait.
- A client's request through the real server and remotes: an end-to-end test, `tests/e2e/<feature>.luau`.
- Physics (a character's walk or fall), `Touched`, a Humanoid that isn't a player's character, or real DataStore limits, which the offline tests don't simulate: an engine spec, `<name>.engine.spec.ts`, run in real Roblox by `mise run test:engine`. A player's character, and its Humanoid's damage and death, ree does emulate: test them end to end.

## UI

React from `@rbxts/react`. Look at each component's picture: `mise run ui` renders its story offline.

`App` (`src/client/app.tsx`) holds the screens, each in a `Layer` (`src/client/ui/layer.tsx`, a ScreenGui kept across respawns), and each screen places itself. Draw with Roblox's instances, and size in rem, not pixels: `const rem = useRem()` (`src/client/ui/rem.tsx`), then `UDim2.fromOffset(rem(12), rem(3))`, so the UI fits a phone as well as a monitor. When a second screen needs the same piece, make it a component in `src/client/ui/` with its story.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; code reaches them through the types in `src/world.d.ts`, such as `Workspace.SpawnLocation`. Each instance is an `.rbxm`, one `Model` per area or asset. Build and change them in Studio through its MCP, and `mise run save` the edits (`.agents/skills/edit-world/SKILL.md`). Without Studio, don't read that skill: make what the feature needs from code when the server starts, and tell the user. To see what's in a model, `rbx-merge textconv <file>`; review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run save` run are in the edit-world skill.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances through the components pattern), while server code indexes the world directly, as the generated types allow. A model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present).

## roblox-ts is not JavaScript
<!-- kit -->

The compiler and ESLint catch the differences (`null`, `.length`, truthiness, `for...in`, JavaScript's globals), and the check names the fix for the ones their messages don't explain.
To check an instance and its children at runtime, let Flamework build the check from a type: `Flamework.createGuard<Model & { Humanoid: Humanoid }>()`. <!-- when: starter=true -->

## Luau in a TypeScript game

A hand-written `.luau` module in `src/` is copied to `out/` as it is, and TypeScript imports it through a `.d.ts` beside it that declares what it returns: give each one that, and a spec that calls it through those types. The check formats, lints and type-checks it (`mise run doc roblox-ts`).

## Player data

`PlayerDataService` (`src/server/player-data/player-data-service.ts`) loads each player's saved data with Lapis (`@rbxts/lapis`) when they join and saves it as it changes; a player whose data doesn't load is kicked to rejoin. To save a new field, add it to `PlayerData`, `DEFAULT_PLAYER_DATA` and `isPlayerData`, and give it to data saved before with a migration in `PLAYER_DATA_COLLECTION`'s `migrations`, all in `src/shared/player-data/player-data.ts`: Lapis rejects data `isPlayerData` doesn't accept, and the player is kicked. Studio's mock store never holds old data, so only `player-data.spec.ts` catches a missing migration: it runs what the first version saved through the migrations. Leave its `FIRST_SAVE` as it is.
Studio saves to a mock store, forgotten when the server stops.

The data lives in the store's `playerData` slice, keyed by player name. The server changes it with the slice's actions, `store.addCoins(player.Name, 1)`; a store subscription writes each change to the save, and the broadcaster sends each player their own (`ownPlayerDataAction` and `ownPlayerData` beside the slice), so a field added later never reaches other clients. A slice action takes the player's name first, as `addCoins` does, or clients get that change only with the full copy the broadcaster sends once a minute. The client reads the player's own with `usePlayerData()` (`src/client/player-data/use-player-data.ts`), as `App` does.

`CoinsService` (`src/server/coins/coins-service.ts`) gives every player a coin a minute: the game's one change to saved data, an example to follow or delete, with `tests/e2e/coins.luau`, the end-to-end test to copy. `Coins` (`src/client/coins/coins.tsx`) shows them, taking the amount as a prop so its story can show any.

## State

State the UI shows lives in Reflex, one slice per game system: a producer holding the system's state and the actions that change it, beside the selectors that read it. Where a value goes:

- A slice of the system that owns it: anything a component shows that comes from outside it, such as coins, a reward's cooldown or a round's time left. Controllers put there what the server sends, and keep no state for the UI themselves.
- A component's `useState`: what only that component shows, such as an open panel. Move it to a slice when another component needs it.

The server and every client hold the same slices, listed in `src/shared/slices.ts`. The server's store (`src/server/store.ts`) is the one to change: its broadcaster sends each action to the clients (of `playerData`, only their own player's), whose stores (`src/client/store.ts`) receive them. The player's saved data is the `playerData` slice, keyed by player name. State the server decides and players see (a round's phase, a score) is a new slice there too, and needs no remotes or controller: add it to `src/shared/slices.ts` and change it on the server's store. A slice only the client holds, such as a round's time the client counts down, joins the client's store alone:

```ts
// src/client/round/round-slice.ts
import { createProducer } from "@rbxts/reflex";

export interface RoundState {
	readonly secondsLeft: number | undefined;
}

const initialState: RoundState = { secondsLeft: undefined };

export const roundSlice = createProducer(initialState, {
	setSecondsLeft: (state, secondsLeft: number | undefined): RoundState => ({ ...state, secondsLeft }),
});

export const selectSecondsLeft = (state: { readonly round: RoundState }) => state.round.secondsLeft;
```

```ts
// src/client/store.ts
import { combineProducers, createBroadcastReceiver } from "@rbxts/reflex";
import { RunService } from "@rbxts/services";
import { roundSlice } from "./round/round-slice";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createClient({});

const receiver = createBroadcastReceiver({ start: () => events.start.fire() });

events.dispatch.connect((actions) => receiver.dispatch(actions));

export const store = combineProducers({ ...slices, round: roundSlice });
if (RunService.IsRunning()) store.applyMiddleware(receiver.middleware);
```

A controller puts what the server sends into a client slice with its action (`store.setSecondsLeft(seconds)`). A component reads the store with `useSelector(selectSecondsLeft)` from `@rbxts/react-reflex`. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `createSelector`. Reflex's API is its README, `node_modules/@rbxts/reflex/README.md`.

## Packages
<!-- kit -->

Add one with `pnpm add <name>` (`-D` for build tools). pnpm installs only versions published at least two weeks ago; when it refuses one, pick an older version.
If the package's scope is new, such as `@rbxts-js`, mount it under `ReplicatedStorage.rbxts_include.node_modules` in `default.project.json` and add it to `typeRoots` in `tsconfig.json`, like the existing scopes.

## Releases and updates
<!-- kit -->

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. Read `.agents/skills/release/SKILL.md` to prepare one. After the user has published to dev, `mise run errors <version>` reads the new errors, with stack traces, with a read-only key.

## Writing for people
<!-- kit -->

Comments, commit messages and pull requests are read by someone who never saw this conversation. Say what the code does and why, not how you got there. When you report back, say how you checked the work: the check passed, which pictures you looked at, what you played in Studio.
