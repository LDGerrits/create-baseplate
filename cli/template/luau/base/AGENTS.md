# my-game

A Roblox game in Luau: Rojo serves it, Rogen places each file in the game, Wally brings the packages, and luau-lsp type-checks it in strict mode against every instance in the game. Services and controllers are plain modules; Vide draws the UI.

Read this file on its own: printed with other files in one command, it is cut off in the middle.

## Look it up, don't recall it
<!-- kit -->

What you remember of Luau's type system, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `.luau-lsp/globalTypes.d.luau` for the class or member, as luau-lsp types it. For what it does, read its page on create.roblox.com: add `.md` to a page's link for Markdown, and start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- Luau itself (types, generics, `--!strict`, string interpolation): https://luau.org, and https://luau.org/typecheck for the type checker.
- Vide: https://centau.github.io/vide/ (a crash course, then the API), and its source in `Packages/_Index/centau_vide@*/vide/src/`. Ripple's Vide hooks: `Packages/_Index/littensy_vide-ripple@*/vide-ripple/src/`; the `README.md` beside them covers Ripple's springs, tweens and their options. <!-- when: starter=true -->
- Any other package: its folder under `Packages/_Index/` (or `ServerPackages/`, `DevPackages/`): the `README.md` when there is one, and the types its source exports. <!-- when: tools.wally=true -->
- Rogen: `rogen doc <topic>` and `rogen help <command> --json`. <!-- when: generator=rogen -->
- Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

Before you change something, look at what's there: the code that calls it, where it lands (`rogen where <path>`), and for the map its file in `world/`. <!-- when: generator=rogen -->
Before you change something, look at what's there: the code that calls it, and where it lands (`mise run where <path>`). <!-- when: generator=none, starter=false -->
Before you change something, look at what's there: the code that calls it, where it lands (`mise run where <path>`), and for the map its file in `world/`. <!-- when: generator=none, starter=true -->

Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, and runs the tests and renders the UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run test -- shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui -- --filter <name>` for one story's picture. They print only their own result: the packages, generated files they need first run silently, and show their output only when they fail. <!-- when: starter=true -->
- For one question, a narrower command answers sooner: `mise run analyze` for type errors. It prints only its own result: the packages and generated files it needs first run silently, and show their output only when they fail. <!-- when: starter=false -->
- Some of the check's rules are this template's conventions, each named in its failure: `layers`, `naming` and `startByName` are on; `specs`, `stories` and `e2e` are off until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Follow the ones that are on, and don't turn one off yourself (a hook stops it): fix what it reports, or ask the user. A spec for each service and a story for each component are how this game is tested either way. The safety rules are always on. <!-- when: starter=true -->
- The check's safety rules, such as which side code runs on, are always on; its conventions are off here until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Don't turn one on or off yourself (a hook stops it): fix what the check reports, or ask the user. <!-- when: starter=false -->
- The project's tools come from mise: `rogen`, `forge`, `ror`, `ree`, `rojo`, `wally`, `stylua`, `selene`, `luau-lsp`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rogen where <path>`, and so on for the commands below and in the skills. <!-- when: starter=true -->
- The project's tools come from mise: `forge`, `rojo`, `stylua`, `selene`, `luau-lsp`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rojo --help`, and so on for the commands below and in the skills. <!-- when: starter=false -->
- When a tool is missing, a task won't start or something in the setup looks broken, run `mise run doctor` before anything else: it checks the tools, packages, generated files, commit hook, `.env` keys and Studio, and prints the command that fixes each problem (`--json` for tools).
- The tasks run Baseplate's tooling, in `.baseplate/tooling/` (its scripts, and the hooks' code). Read it when a check's message isn't enough, but don't change it: a hook stops edits there, and `create-baseplate sync` replaces it whole. To change what the game checks, ask the user: the rules are in `.baseplate/project.json`'s `rules`, and a task can be overridden in `mise.toml`.
- `mise run dev` serves the code to Studio: it is the "serve script" that Rogen's section below refers to. <!-- when: generator=rogen -->
- `mise run dev` serves the code to Studio, where the user connects Rojo's plugin. <!-- when: generator=none -->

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

Code in `src/` sits in four layers, and a module requires only down: `app`, then `features`, then `game`, then `platform`. The check reads every `require` through `sourcemap.json` and fails on anything else.

- `app/`: the entry scripts: `app/server/Main.server.luau` starts every service, a module named `…Service` in a `server/` folder, and `app/client/Start.luau` (which `Main.client.luau` runs) every controller, a module named `…Controller` in a `client/` folder, each by calling its `start` function: lower layers first (`platform`, then `game`, then `features`). They find them by name (`platform/loader`), so a new one starts without being listed. It may require every layer. `app/client/App.luau` is the UI root, which `Start.luau` mounts; a screen goes in it (`.agents/skills/build-ui/SKILL.md`).
- `features/<feature>/`: what the game could ship without: a shop, quests, a season. Its service is `server/<Name>Service.luau` and its controller `client/<Name>Controller.luau`, each a module with a `start` function. It may require `game`, `platform` and other features, but the features never require each other in a cycle.
- `game/<system>/`: the always-on systems: platform singletons (the one `ProcessReceipt`, the player's saved data), what features build on (currency, teams) and concepts several features write. It never requires a feature or `app`.
- `platform/<module>/`: game-agnostic Roblox code that would move unchanged to another game: network middleware, sound playback, UI primitives. It requires none of the other layers.

A feature or a system? Delete the folder: if the game still works, it's a feature; if other code breaks, it belongs in `game/`.

Inside a feature or module, and in `app/`, the folder a file sits in decides where it runs, and its path in the game: `ServerScriptService.<layer>.<name>`:

- `server/`: only on the server, never sent to clients: `ServerScriptService.features.<feature>`. Rules, validation and secrets go here.
- `client/`: only on the player's device: `StarterPlayerScripts.features.<feature>`, copied into each player.
- `shared/`: both: `ReplicatedStorage.Shared.features.<feature>`. It can't require `server/` or `client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

Name each file after what it holds: `InventoryService.luau`.

Require by instance path, the way `rogen where <file>` prints it: `require(ReplicatedStorage.Shared.features.shop.ShopNetwork)`. A client file's folder on disk (`features/shop/client/`) is not in the instance tree, so a client module requires another by where it lands in `StarterPlayerScripts`: `require(script.Parent.Parent.Parent.platform.ui.Button)` from `features/shop/client/ShopController.luau`.

Code meets in three ways. Require directly by default: a feature requires the service it needs. When one owner has many contributors, put a registry in `game/`: the one `ProcessReceipt` handler lives there, and each feature registers its product handlers with it, so `game/` never requires a feature. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, made with the `Signal` package: `changed = Signal.new() :: Signal.Signal<Player, number>`. Never a string-keyed event bus.

## Server and client

Remotes are [Remo](https://github.com/littensy/remo)'s, as its network module shows; Remo has no README: its API and types are in `Packages/_Index/littensy_remo@*/remo/src/types.luau`.

- **Never trust the client.** Clients ask; services decide. Check every request on the server: rate limits, ownership, cost, distance, cooldowns. The server takes what clients send only through Remo remotes, whose validators drop calls with the wrong arguments and whose throttle drops floods; the throttle fits the action (a purchase is one a second, not twenty).
- **Services own server state.** A service keeps its state in its module and only it changes it; other code calls its functions. Depend on another service by requiring it.
- **Controllers run the client side.** A controller handles input and the server's events and keeps what the UI shows; the UI reads it from there.
- **Clean up what you start.** What lives as long as something else (a tagged part, a player, a round) goes in a `Janitor` from the package of that name: its connections, the threads `task.delay` returns, the instances it made. Destroy the Janitor when that thing ends. Connections to an instance end when it is destroyed.
- **Wait with `task`** (`task.delay`, `task.wait`, `task.cancel`), not Promise: Janitor's package brings Promise along, but the game doesn't use it.

## Tests

`mise run test` runs them offline in ree, an emulated Roblox engine, in a few seconds. Pick the kind by what you test:

- A service's rules and decisions: a spec, `<Name>.spec.luau` beside the code, with Jest from `ReplicatedStorage.DevPackages.JestGlobals`. Pass time in as a parameter (`now: number?`) so the spec doesn't wait.
- A client's request through the real server and remotes: an end-to-end test, `tests/e2e/<feature>.luau`.
- Physics (a character's walk or fall), `Touched`, a Humanoid that isn't a player's character, or real DataStore limits, which ree doesn't emulate: an engine spec, `<Name>.engine.spec.luau`, run in real Roblox by `mise run test:engine`. A player's character, and its Humanoid's damage and death, ree does emulate: test them end to end.

A failing test's trace names the instance and the file: `ServerScriptService.features.shop.ShopService.spec:22 → src/features/shop/server/ShopService.spec.luau:22`.

## UI

Vide from `ReplicatedStorage.Packages.Vide`. Look at each component's picture: `mise run ui` renders its story offline.

Sound plays through `src/platform/sound/client/Sound.luau`, in one of three sound groups, `"Effects"`, `"Music"` or `"UI"`: `Sound.play(id, "Effects")`. Music plays one looped track at a time, which `Sound.stop("Music")` ends. A settings screen sets each group's volume with `Sound.setVolume`. The button already clicks in the UI group.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; luau-lsp types them from `sourcemap.json`, so `workspace.SpawnLocation` is a `SpawnLocation` and a part that isn't there fails the check. Each instance is an `.rbxm`, one `Model` per area or asset. Build and change them in Studio through its MCP, and sync the edits back (`.agents/skills/edit-world/SKILL.md`); read one with `rbx-merge textconv <file>`, and review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run sync` run are in the edit-world skill.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances through the components pattern), while server code indexes the world directly, as the generated types allow. A model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present).

## Luau gotchas
<!-- kit -->

luau-lsp and Selene catch most mistakes. These they don't explain:

- `#` is unreliable on a table with `nil` holes: setting an array element to `nil` leaves a hole, so remove it with `table.remove`.
- Only `nil` and `false` are falsy: `0` and `""` are true.
- A function passed to `pcall` must return the same types on every path; `pcall` returns `ok`, then those values or the error.
- Calling `(given or fallback)(x)` fails as a call on a union type: assign the function to a local typed as one function type, `local check: (Model) -> boolean = given or fallback`, then call that.

## Player data

This game has no data library yet. To save players' data, suggest ProfileStore to the user, which `mise run add -- --data profilestore` adds (Lapis is `--data lapis`), rather than calling `DataStoreService` by hand: saving written by hand loses data when a player joins a second server before the first saved, or a write fails, which ProfileStore's session locking and retries prevent. It brings the system that loads and saves each player's data, in `game/`, with its specs, and the one handler of developer product purchases.

## Packages
<!-- kit -->

A library the starter offers as an add-on (player data, state, the UI library, components, Asphalt) comes in with `mise run add -- --<question> <choice>` instead, which brings the game's code for it as a new game would have it, and keeps your changes; `mise run add` lists them. Ask the user before you change one. <!-- when: starter=true -->
The game's Roblox packages come from Wally: add one to `wally.toml` under `[dependencies]` (shared), `[server-dependencies]` (server only, in `ServerScriptService.ServerPackages`) or `[dev-dependencies]` (tests and stories, in `ReplicatedStorage.DevPackages`), pinned exactly (`Name = "scope/name@=1.2.3"`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=true -->
This project has no Roblox packages yet. They come from Wally, which adds tools and a mount, so propose it to the user first. Then add the tools (`mise use github:UpliftGames/wally github:JohnnyMorganz/wally-package-types`), a `wally.toml` with the packages under `[dependencies]` pinned exactly (`Name = "scope/name@=1.2.3"`), and `Packages` to `default.project.json` as `ReplicatedStorage.Packages` (`{ "$path": "Packages" }`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=false -->

The tools written for Node (Rogen, rbx-forge, jest-roblox) are Baseplate's own, in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), which `create-baseplate sync` replaces with each release; the game has no `package.json`. <!-- when: starter=true -->
The tools written for Node (rbx-forge and the rest) are Baseplate's own, in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), which `create-baseplate sync` replaces with each release; the project has no `package.json` of its own for them. <!-- when: starter=false, adopted=false -->
The tools written for Node (rbx-forge and the rest) are Baseplate's own, in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), installed by `mise run install` with pnpm and replaced by `create-baseplate sync` with each release; the project's own package files are not touched. <!-- when: starter=false, adopted=true -->

## Releases and updates
<!-- kit -->

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. Read `.agents/skills/release/SKILL.md` to prepare one. After the user has published to dev, `mise run errors -- <version>` reads the new errors, with stack traces, with a read-only key.

## Writing for people
<!-- kit -->

Comments, commit messages and pull requests are read by someone who never saw this conversation. Say what the code does and why, not how you got there. When you report back, say how you checked the work: the check passed, which pictures you looked at, what you played in Studio.

<!-- rogen -->
## Rogen

This repo uses Rogen: each `*.rogen.json` generates the `*.project.json` beside it from folder and file names.

- A file's path on disk is not its path in the game. Run `rogen where <path>` to see where it lands and how to require it.
- The outermost route wins, so `shared/server/Save.luau` ships to clients. Keep server-only code under a server route.
- After you add, move or delete files, run `rogen check <paths>` and fix what it prints.
- Edit the `*.rogen.json`, never the `*.project.json`. Packages go in its `tree`, and a change to `routes` goes in every `*.rogen.json` it concerns.
- To sync to Studio, use the repo's serve script, or run `rogen serve --json` in the background.
- For anything else, run `rogen doc <topic>` or `rogen help <command> --json`.
<!-- /rogen -->
