# my-game

A Roblox game in Luau: Rojo serves it, Wally brings the packages, and luau-lsp type-checks it in strict mode against every instance in the game. Each system is a module and a script that starts it; Vide draws the UI.

Read this file on its own: printed with other files in one command, it is cut off in the middle.

## Look it up, don't recall it
<!-- kit -->

What you remember of Luau's type system, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `.luau-lsp/globalTypes.d.luau` for the class or member, as luau-lsp types it. For what it does, read its page on create.roblox.com: add `.md` to a page's link for Markdown, and start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- Luau itself (types, generics, `--!strict`, string interpolation): https://luau.org, and https://luau.org/typecheck for the type checker.
- Vide: https://centau.github.io/vide/ (a crash course, then the API), and its source in `Packages/_Index/centau_vide@*/vide/src/`. <!-- when: starter=true -->
- Any other package: its folder under `Packages/_Index/` (or `ServerPackages/`, `DevPackages/`): the `README.md` when there is one, and the types its source exports. <!-- when: tools.wally=true -->
- Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

Before you change something, look at what's there: the code that calls it, and where it lands (`mise run where <path>`). <!-- when: starter=false -->
Before you change something, look at what's there: the code that calls it, where it lands (`mise run where <path>`), and for the map its file in `world/`. <!-- when: starter=true -->

Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, starts the game and fails on an error in its first seconds, and runs the tests and renders the UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, starts the game and fails on an error in its first seconds, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- **Play what you changed before you say it works.** `mise run play` runs the game offline, its server and one player, and saves a picture of the screen: look at it. Tell it what to do, one action each: `mise run play "wait 5" "key W 2" "click Buy" "shot shop" "server return #game.Players:GetPlayers()"` (`--help` lists them; a game with several places takes the place's name first). It takes seconds and needs no Studio. Walking into a part doesn't fire the server's `Touched` there; the action `"touch Coin"` does. When the user flagged a moment while playing ("look at my flag"), `mise run play --flag` shows their screen and note and puts you back there: your actions go on from that moment, and running it again after a fix shows whether it's gone.
- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run test shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui --filter <name>` for one story's picture. They print only their own result: the packages, generated files they need first run silently, and show their output only when they fail. <!-- when: starter=true -->
- For one question, a narrower command answers sooner: `mise run analyze` for type errors. It prints only its own result: the packages and generated files it needs first run silently, and show their output only when they fail. <!-- when: starter=false -->
- Some of the check's rules are this template's conventions, each named in its failure: `naming` and `startByName` are on; `specs`, `stories` and `e2e` are off until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Follow the ones that are on, and don't turn one off yourself (a hook stops it): fix what it reports, or ask the user. A spec for each service and a story for each component are how this game is tested either way. The safety rules are always on. <!-- when: starter=true -->
- The check's safety rules, such as which side code runs on, are always on; its conventions are off here until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Don't turn one on or off yourself (a hook stops it): fix what the check reports, or ask the user. <!-- when: starter=false -->
- The project's tools come from mise: `forge`, `ror`, `ree`, `rojo`, `wally`, `stylua`, `selene`, `luau-lsp`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rojo --help`, and so on for the commands below and in the skills. <!-- when: starter=true -->
- The project's tools come from mise: `forge`, `rojo`, `stylua`, `selene`, `luau-lsp`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rojo --help`, and so on for the commands below and in the skills. <!-- when: starter=false -->
- When a tool is missing, a task won't start or something in the setup looks broken, run `mise run doctor` before anything else: it checks the tools, packages, generated files, commit hook, `.env` keys and Studio, and prints the command that fixes each problem (`--json` for tools).
- The tasks run Baseplate's tooling, in `.baseplate/tooling/` (its scripts, and the hooks' code). Read it when a check's message isn't enough, but don't change it: a hook stops edits there, and `create-baseplate sync` replaces it whole. To change what the game checks, ask the user: the rules are in `.baseplate/project.json`'s `rules`, and a task can be overridden in `mise.toml`.
- `mise run dev` opens the user's Studio on the world and syncs the code into it. <!-- when: managed=full -->
- `mise run dev` serves the code to Studio, where the user connects Rojo's plugin. <!-- when: managed=partial -->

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

Code in `src/` sits in three folders, one for the side it runs on, and Rojo mounts each on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`, copied into each player.
- `src/shared/`: both: `ReplicatedStorage.Shared`. It can't require `src/server/` or `src/client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`. `src/client/App.luau` is the UI root, which `Ui.client.luau` mounts.

Each system is a module and a script that starts it: a shop's `ShopService.luau` holds its state and rules and a `start` function, and `Shop.server.luau` beside it, a script Roblox runs when the server starts, calls it (`require(script.Parent.ShopService).start()`); a controller and its `.client.luau` script are the same on the client. Nothing lists them.

The game's own code sits in the side folders directly. An area of the game with several files of its own gets a folder in each side that has code for it: the UI's building blocks are in `src/client/ui/`, and a shop would be `src/server/shop/`, `src/client/shop/` and `src/shared/shop/`, a lowercase name since it is part of the require path. Keep a file flat until its area needs that; a `server`, `client` or `shared` folder inside a side folder is refused. Name each file after what it holds: `InventoryService.luau`.

Require by instance path, which is the file's path under its side folder: `require(ReplicatedStorage.Shared.Settings)` is `src/shared/Settings.luau`, and `require(ReplicatedStorage.Shared.shop.ShopNetwork)` is `src/shared/shop/ShopNetwork.luau`.

Code meets in two ways. Require directly by default: a feature requires the service it needs. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, made with the `Signal` package: `changed = Signal.new() :: Signal.Signal<Player, number>`. Never a string-keyed event bus.

## Server and client

Remotes are [Remo](https://github.com/littensy/remo)'s, as its network module shows; Remo has no README: its API and types are in `Packages/_Index/littensy_remo@*/remo/src/types.luau`.

- **Never trust the client.** Clients ask; services decide. Check every request on the server: rate limits, ownership, cost, distance, cooldowns. The server takes what clients send only through Remo remotes, whose validators drop calls with the wrong arguments and whose throttle drops floods; the throttle fits the action (a purchase is one a second, not twenty).
- **Services decide.** A service holds its system's rules, as functions a spec can call, and owns the state they change: other code calls its functions. Depend on another service by requiring it. Where the game has a state library (the State section of this file), that holds the state, and a service changes it through the library: a slice's actions, or a signal's setter.
- **Controllers run the client side.** A controller handles input and the server's events. Where the game has a state library, it puts there what the UI shows and keeps none of it; without one, it keeps what the UI shows, and the UI reads it from there.
- **Clean up what you start.** What lives as long as something else (a tagged part, a player, a round) goes in a `Janitor` from the package of that name: its connections, the threads `task.delay` returns, the instances it made. Destroy the Janitor when that thing ends. Connections to an instance end when it is destroyed.
- **Wait with `task`** (`task.delay`, `task.wait`, `task.cancel`), not Promise: Janitor's package brings Promise along, but the game doesn't use it.

## Tests

`mise run test` runs them offline in ree, an emulated Roblox engine, in a few seconds. Pick the kind by what you test:

- A service's rules and decisions: a spec, `<Name>.spec.luau` beside the code, with Jest from `ReplicatedStorage.DevPackages.JestGlobals`. Pass time in as a parameter (`now: number?`) so the spec doesn't wait.
- A client's request through the real server and remotes: an end-to-end test, `tests/e2e/<feature>.luau`.
- Physics (a character's walk or fall), `Touched`, a Humanoid that isn't a player's character, or real DataStore limits, which the offline tests don't simulate: an engine spec, `<Name>.engine.spec.luau`, run in real Roblox by `mise run test:engine`. A player's character, and its Humanoid's damage and death, ree does emulate: test them end to end.

A failing test's trace names the instance and the file: `ServerScriptService.shop.ShopService.spec:22 → src/server/shop/ShopService.spec.luau:22`.

## UI

Vide from `ReplicatedStorage.Packages.Vide`. Look at each component's picture: `mise run ui` renders its story offline.

`App` (`src/client/App.luau`) is a ScreenGui kept across respawns that holds the screens, and each screen places itself. Draw with Roblox's instances, and size in rem, not pixels: `rem(1.5)` from `src/client/ui/Rem.luau`, read inside a function property so it follows the screen, so the UI fits a phone as well as a monitor.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; luau-lsp types them from `sourcemap.json`, so `workspace.SpawnLocation` is a `SpawnLocation` and a part that isn't there fails the check. Each instance is an `.rbxm`, one `Model` per area or asset. Build and change them in Studio through its MCP, and `mise run save` the edits (`.agents/skills/edit-world/SKILL.md`). Without Studio, don't read that skill: make what the feature needs from code when the server starts, and tell the user. To see what's in a model, `rbx-merge textconv <file>`; review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run save` run are in the edit-world skill.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances through the components pattern), while server code indexes the world directly, as the generated types allow. A model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present).

## Luau gotchas
<!-- kit -->

luau-lsp and Selene catch most mistakes. These they don't explain:

- `#` is unreliable on a table with `nil` holes: setting an array element to `nil` leaves a hole, so remove it with `table.remove`.
- Only `nil` and `false` are falsy: `0` and `""` are true.
- A function passed to `pcall` must return the same types on every path; `pcall` returns `ok`, then those values or the error.
- Calling `(given or fallback)(x)` fails as a call on a union type: assign the function to a local typed as one function type, `local check: (Model) -> boolean = given or fallback`, then call that.

## Player data

`src/server/playerdata/PlayerData.server.luau` loads each player's saved data with ProfileStore (`ServerScriptService.ServerPackages.ProfileStore`) when they join and ends the session when they leave; a player whose data doesn't load, or whose session another server takes, is kicked to rejoin. Add a saved field to the `PlayerData` type and `DEFAULT` in `src/shared/playerdata/PlayerData.luau`; `Reconcile` gives it to data saved before.
Studio saves to a mock store, forgotten when the server stops. A change is a changed copy: `table.clone` copies one level, so also copy each nested table you change.

The server keeps it in a signal (`src/server/playerdata/PlayerDataState.luau`) and changes it with `PlayerDataState.update(player.Name, function(data) ... end)`; a subscription writes each change to the save, and CharmSync sends each player their own copy, which the client keeps in its own `PlayerDataState` (`src/client/`). UI reads it with `useAtom(PlayerDataState.get)`, as `App` does.

`src/server/coins/CoinsService.luau`, started by `Coins.server.luau`, gives every player a coin a minute: the game's one change to saved data, for the next to follow, with `tests/e2e/coins.luau` as the end-to-end test to copy. `Coins` (`src/client/coins/Coins.luau`) shows them, taking the amount as a prop so its story can show any.

## State

State the UI shows lives in Charm signals, from `ReplicatedStorage.Packages.Charm`: `Charm.signal(0)` returns a getter and a setter, kept in the module of the system that owns them. That is anything a component shows that comes from outside it: controllers set the signals from what the server sends, and keep no state for the UI themselves; what only one component shows stays in that component. Derive values with `Charm.computed`, and react to changes outside UI with `Charm.effect` or `Charm.subscribe`. UI reads a signal with `useAtom(getter)` from `ReplicatedStorage.Packages.VideCharm`, which gives a Vide source that follows it. Charm's API is its README, `Packages/_Index/littensy_charm@*/charm/README.md`.

The server sends a client its signals with CharmSync (`ReplicatedStorage.Packages.CharmSync`): `CharmSync.server.addSignalsToClient(player, { name = getter })` on the server and `CharmSync.client.addSignals({ name = setter })` on the client, as the player's data does.

A spec can't require a module that loads Charm: Jest refuses the string requires inside it. Keep a rule in a module of its own, as `src/server/coins/Payout.luau` does, and test that; test what the signals do end to end.

## Packages
<!-- kit -->

The game's Roblox packages come from Wally: add one to `wally.toml` under `[dependencies]` (shared), `[server-dependencies]` (server only, in `ServerScriptService.ServerPackages`) or `[dev-dependencies]` (tests and stories, in `ReplicatedStorage.DevPackages`), pinned exactly (`Name = "scope/name@=1.2.3"`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=true -->
This project has no Roblox packages yet. They come from Wally, which adds tools and a mount, so propose it to the user first. Then add the tools (`mise use github:UpliftGames/wally github:JohnnyMorganz/wally-package-types`), a `wally.toml` with the packages under `[dependencies]` pinned exactly (`Name = "scope/name@=1.2.3"`), and `Packages` to `default.project.json` as `ReplicatedStorage.Packages` (`{ "$path": "Packages" }`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=false -->

The tools written for Node (rbx-forge, jest-roblox) are Baseplate's own, in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), which `create-baseplate sync` replaces with each release; the game has no `package.json`. <!-- when: starter=true -->
The tools written for Node (rbx-forge and the rest) are Baseplate's own, in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), which `create-baseplate sync` replaces with each release; the project has no `package.json` of its own for them. <!-- when: starter=false, adopted=false -->
The tools written for Node (rbx-forge and the rest) are Baseplate's own, in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), installed by `mise run install` with pnpm and replaced by `create-baseplate sync` with each release; the project's own package files are not touched. <!-- when: starter=false, adopted=true -->

## Releases and updates
<!-- kit -->

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. Read `.agents/skills/release/SKILL.md` to prepare one. After the user has published to dev, `mise run errors <version>` reads the new errors, with stack traces, with a read-only key.

## Writing for people
<!-- kit -->

Comments, commit messages and pull requests are read by someone who never saw this conversation. Say what the code does and why, not how you got there. When you report back, say how you checked the work: the check passed, which pictures you looked at, what you played in Studio.
