# my-game

A Roblox game in TypeScript: roblox-ts compiled by Sloptor, placed in the game by Rojo, with Flamework for services and controllers and React for the UI. The code runs as Luau, not JavaScript (see roblox-ts is not JavaScript).

## The game
<!-- kit -->

Not filled in yet: who plays it, and what is never given up. Offer to write it here, in a few lines, from what the user asks for.

## Look it up, don't recall it
<!-- kit -->

What you remember of roblox-ts, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `node_modules/@rbxts/types/include/generated/None.d.ts` for the class or member. Each has a doc comment and a `create.roblox.com` link; add `.md` to that link for the page as Markdown. Start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- roblox-ts's own types (`Promise`, arrays, maps): `node_modules/@rbxts/compiler-types/types/`.
- Flamework: the `.d.ts` files in `node_modules/@flamework/core/out/` and `node_modules/@flamework/networking/out/` (events, functions, middleware). <!-- when: starter=true -->
- React: `node_modules/@rbxts/react/README.md` (how React Lua differs) and `node_modules/@rbxts/react/src/index.d.ts`; its hooks in `node_modules/@rbxts/pretty-react-hooks/README.md`. <!-- when: starter=true -->
- Any other package: its `README.md` and `.d.ts` files in `node_modules/<name>/`.
- Luau, for the end-to-end tests and any hand-written `.luau` module: https://luau.org.
- Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats, compiles, lints (applying the fixes ESLint can make), builds the place, starts the game and fails on an error in its first seconds, and runs the tests and UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you. After each file you write, from an edit tool or the shell, they hand you the problems left in it, and say nothing when it has none; an import of a file that isn't there yet, or a name nothing uses, waits until you stop. When you stop, and on each commit, they run the check on what you changed and hand you what failed. A push runs it in full first, unless it passed on that already, which can take a minute. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats, compiles, lints (applying the fixes ESLint can make), builds the place, starts the game and fails on an error in its first seconds, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you. After each file you write, from an edit tool or the shell, they hand you the problems left in it, and say nothing when it has none; an import of a file that isn't there yet, or a name nothing uses, waits until you stop. When you stop, and on each commit, they run the check on what you changed and hand you what failed. A push runs it in full first, unless it passed on that already, which can take a minute. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- **Play what you changed before you say it works.** `mise run play` runs the game offline in seconds, its server and one player, and saves a picture of the screen: look at it. Give it actions to walk, click, touch a part and run code (`mise run play -- --help` lists them, and `mise run doc play` says how to get to the moment you want; a game with several places takes the place's name first). When the user flagged a moment while playing ("look at my flag"), `mise run play --flag` puts you back there.
- **To look at one thing your code makes**, a model or an effect, don't play until it shows up: `mise run render --script build/look.luau` pictures what that script builds with the game's modules, and `--moments 6` how it moves. So `render` to look at a thing, `play` to try the game, a test for numbers. <!-- when: starter=true -->
- For one question, narrower commands answer sooner: `mise run compile` for type errors, `mise run lint <files>` for the linters' problems, `mise run test shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui --filter <name>` for one story's picture. <!-- when: starter=true -->
- For one question, narrower commands answer sooner: `mise run compile` for type errors, `mise run lint <files>` for the linters' problems. <!-- when: starter=false -->
- When a rule in this file is in the way of the task, say so and ask the user: don't break it quietly, and don't bend the task around it.
- A check or test that says it didn't finish has neither failed nor passed: the machine was busy. Change nothing for it, and run it again.
- If a tool isn't found, run it as `mise x -- <tool>`. When a task won't start or the setup looks broken, run `mise run doctor` first: it prints the command that fixes each problem.
- The tasks run Baseplate's tooling, in `.baseplate/tooling/`: read it when a check's message isn't enough, but don't change it (a hook stops edits there, and `mise run upgrade` replaces it whole). To change what the game checks, ask the user: a task can be overridden in `mise.toml`.
- `mise run dev` compiles on save, opens the user's Studio on the world and syncs the code into it. <!-- when: managed=full -->
- `mise run dev` compiles on save and serves the code to Studio, where the user connects Rojo's plugin. <!-- when: managed=partial -->

## Skills
<!-- kit -->

Before the work a skill covers, read it: `.agents/skills/<name>/SKILL.md`.

- `write-tests`: whether a change needs a test, a spec, an end-to-end test or an engine spec, or a test that fails. <!-- when: starter=true -->
- `write-tests`: whether a change needs a test, a spec, or a test that fails. <!-- when: starter=false, jestSpecs=true -->
- `build-ui`: a component, a screen or the UI root; restyling; UI that looks wrong. <!-- when: starter=true -->
- `edit-world`: the map, lighting or placed models in `world/`: building them in Studio through its MCP, looking at them, syncing Studio's edits back.
- `drive-studio`: what `mise run play` can't answer: playing in real Studio, its output, a screenshot.
- `improve-performance`: something slow: lag, dropped frames, a costly script, screen or map.
- `upgrade`: a new create-baseplate, a `*.baseplate-new` file, a failing `agent-files` check, a tool or package update. <!-- when: starter=true -->
- `upgrade`: a `*.baseplate-new` file, a failing `agent-files` check, a tool or package update. <!-- when: starter=false -->

What only one feature needs goes in a skill too, not in this file: `.agents/skills/<name>/SKILL.md`, a line in this list, and a rule in `.claude/rules/<name>.md` whose `paths` are the feature's folders, as the rules there have. Without the rule, nothing brings the skill up.

## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, compiled to `out/` and mounted by Rojo on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`.
- `src/shared/`: both: `ReplicatedStorage.shared`. It can't import `src/server/` or `src/client/` code; ESLint enforces the sides.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`.

- `src/server/runtime.server.ts` starts every Flamework service in a file named `<name>-service.ts` anywhere in `src/server/`, and `src/client/runtime.client.tsx` every controller in `src/client/` named `<name>-controller.ts`, then mounts the UI. Their `Flamework.addPathsGlob` patterns find them by file name, so a new one starts without being imported.
- `src/client/app.tsx` is the UI root: the screens, in their layers. `src/client/providers.tsx` wraps it in what every screen reads.

## Server and client

Flamework checks the types of what clients send, not whether a request is allowed, and the check fails on a client-to-server remote the server takes without middleware: give each one middleware that limits how often it may come (a `Networking.EventMiddleware`), and check each request in the service (ownership, cost, cooldowns), since a client can send anything. A service depends on another through its constructor: `constructor(private readonly shop: ShopService) {}`.

## Tests

`mise run test` runs them offline in r-engine, an emulated Roblox engine, in a few seconds. Most changes need no new one: the `write-tests` skill says which to keep. Pick the kind by what you test:

- A rule in the code: a spec, `<name>.spec.ts` beside the code.
- A client's request through the real server and remotes: an end-to-end test, `tests/e2e/<feature>.luau`.
- What r-engine doesn't emulate (it names the member, or a wait never ends) or real DataStore limits: an engine spec, `<name>.engine.spec.ts`, run in real Roblox by `mise run test:engine`.

## UI

React from `@rbxts/react`. Look at each component's picture: `mise run ui` renders its story offline.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; code reaches them through the types in `src/world.d.ts`, such as `Workspace.SpawnLocation`. Each instance is an `.rbxm`. Build and change them in Studio through its MCP, and `mise run save` the edits (`.agents/skills/edit-world/SKILL.md`). Without Studio, don't read that skill: make what the feature needs from code when the server starts, and tell the user. To see what's in a model, `rbx-merge textconv <file>`; review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run save` run are in the edit-world skill.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout), while server code indexes the world directly, as the generated types allow.

## roblox-ts is not JavaScript
<!-- kit -->

The compiler and ESLint catch the differences (`null`, `.length`, truthiness, `for...in`, JavaScript's globals), and the check names the fix for the ones their messages don't explain.
A variable, function, parameter or import can't have a name Luau or roblox-ts keeps for itself: `and`, `elseif`, `end`, `error`, `game`, `local`, `math`, `next`, `nil`, `not`, `or`, `pairs`, `repeat`, `script`, `select`, `string`, `table`, `then`, `type`, `until`.
To check an instance and its children at runtime, let Flamework build the check from a type: `Flamework.createGuard<Model & { Humanoid: Humanoid }>()`. <!-- when: starter=true -->

## Luau in a TypeScript game

A hand-written `.luau` module in `src/` is copied to `out/` as it is, and TypeScript imports it through a `.d.ts` beside it that declares what it returns: give each one that. The check formats, lints and type-checks the module, but nothing compares it with its `.d.ts`: call it once through those types to see that they agree, and keep that as a spec only when it clears the `write-tests` skill's bar.

## Player data

`PlayerDataService` (`src/server/player-data/player-data-service.ts`) loads each player's saved data with Lapis (`@rbxts/lapis`) when they join and saves it as it changes; a player whose data doesn't load is kicked to rejoin. To save a new field, add it to `PlayerData`, `DEFAULT_PLAYER_DATA` and `isPlayerData`, and give it to data saved before with a migration in `PLAYER_DATA_COLLECTION`'s `migrations`, all in `src/shared/player-data/player-data.ts`: Lapis rejects data `isPlayerData` doesn't accept, and the player is kicked. Studio's mock store never holds old data, so only `player-data.spec.ts` catches a missing migration: it runs what the first version saved through the migrations. Leave its `FIRST_SAVE` as it is.
Servers on the old version keep running after a publish, and they kick a player whose newer save they can't load. So `isPlayerData` accepts fields it doesn't know, and a migration that only adds a field is marked: `{ backwardsCompatible: true, migrate: ... }`. Leave one that removes or changes a field unmarked, and tell the user to restart the old servers after publishing (Creator Dashboard, Server management, "Restart only servers with outdated versions").
Studio saves to a mock store, forgotten when the server stops.

The data lives in the store's `playerData` slice, keyed by player name. The server changes it with the slice's actions, `store.addCoins(player.Name, 1)`; a store subscription writes each change to the save, and the broadcaster sends each player their own (`ownPlayerDataAction` and `ownPlayerData` beside the slice), so a field added later never reaches other clients. A slice action takes the player's name first, as `addCoins` does, or clients get that change only with the full copy the broadcaster sends once a minute. The client reads the player's own with `usePlayerData()` (`src/client/player-data/use-player-data.ts`), as `App` does.

`CoinsService` (`src/server/coins/coins-service.ts`) gives every player a coin a minute: the game's one change to saved data, an example to follow or delete, with `tests/e2e/coins.luau`, the end-to-end test to copy. `Coins` (`src/client/coins/coins.tsx`) shows them, taking the amount as a prop so its story can show any.

## State

State the UI shows lives in Reflex slices. State the server decides and players see (a round's phase, a score) is a slice in `src/shared/slices.ts`, which the server and every client hold, and needs no remotes: change it on the server's store (`src/server/store.ts`), whose broadcaster sends each action to the clients (of `playerData`, only their own player's). An action dispatched on a client's store changes that client alone. A slice only the client holds joins the client's store (`src/client/store.ts`) alone; the build-ui skill shows one. A selector returns a value the state holds, not a table it makes, or the component renders again on every action; derive one with `createSelector`. Reflex's API is its README, `node_modules/@rbxts/reflex/README.md`.

## Packages
<!-- kit -->

Add one with `pnpm add <name>` (`-D` for build tools). pnpm installs only versions published at least two weeks ago; when it refuses one, pick an older version.
If the package's scope is new, such as `@rbxts-js`, mount it under `ReplicatedStorage.rbxts_include.node_modules` in `default.project.json` and add it to `typeRoots` in `tsconfig.json`, like the existing scopes.

## Releases and updates
<!-- kit -->

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. `mise run doc publishing` says how the game is published. After the user has published to dev, `mise run errors <version>` reads the new errors, with stack traces, with a read-only key.
