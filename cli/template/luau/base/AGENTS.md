# my-game

A Roblox game in Luau: Rojo serves it, Rogen places each file in the game, Wally brings the packages, and luau-lsp type-checks it in strict mode against every instance in the game. Services and controllers are plain modules; Vide draws the UI.

## Look it up, don't recall it

What you remember of Luau's type system, Vide, Rogen and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `.luau-lsp/globalTypes.d.luau` for the class or member, as luau-lsp types it. For what it does, read its page on create.roblox.com: add `.md` to a page's link for Markdown, and start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- Luau itself (types, generics, `--!strict`, string interpolation): https://luau.org, and https://luau.org/typecheck for the type checker.
- Vide: https://centau.github.io/vide/ (a crash course, then the API), and its source in `Packages/_Index/centau_vide@*/vide/src/`. Ripple's Vide hooks: `Packages/_Index/littensy_vide-ripple@*/vide-ripple/src/`; the `README.md` beside them covers Ripple's springs, tweens and their options.
- Any other package: its folder under `Packages/_Index/` (or `ServerPackages/`, `DevPackages/`): the `README.md` when there is one, and the types its source exports.
- Rogen: `rogen doc <topic>` and `rogen help <command> --json`. Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

Before you change something, look at what's there: the code that calls it, where it lands (`rogen where <path>`), and for the map its file in `world/`. Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work

`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, runs the tests and renders the UI stories, in about three seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish.

- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run test -- shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui -- --filter <name>` for one story's picture. They print only their own result: the packages, generated files they need first run silently, and show their output only when they fail.
- Some of the check's rules are this template's conventions, not safety: `layers`, `naming`, `startByName`, `specs`, `stories` and `e2e`, each named in its failure. `specs`, `stories` and `e2e` are off until `package.json` turns them on (`"baseplate": { "rules": { "specs": true } }`); a game turns any other off with `false`. The check's last line lists the ones that are off. Follow the rules that are on, and don't turn one off yourself (a hook stops it): fix what it reports, or ask the user. Writing a spec for a service and a story for a component is still how this game is tested, whether or not its rule is on. The safety rules (which side code runs on, unguarded remotes, saving player data by hand) can't be turned off.
- The project's tools come from mise: `rogen`, `forge`, `ror`, `ree`, `rojo`, `wally`, `stylua`, `selene`, `luau-lsp`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rogen where <path>`, and so on for the commands below and in the skills.
- The tasks run Baseplate's tooling, in `.baseplate/tooling/` (its scripts, and the hooks' code). Read it when a check's message isn't enough, but don't change it: a hook stops edits there, and `create-baseplate sync` replaces it whole. To change what the game checks, ask the user: the rules are in `package.json`'s `baseplate.rules`, and a task can be overridden in `mise.toml`.
- `mise run dev` serves the code to Studio: it is the "serve script" that Rogen's section below refers to.

## Skills

Before the work a skill covers, read it: `.agents/skills/<name>/SKILL.md`.

- `add-feature`: a new mechanic, system or screen (a shop, a quest, a daily reward).
- `write-tests`: a spec, an end-to-end test or an engine spec, or a test that fails.
- `build-ui`: a component, a screen or the UI root; restyling; UI that looks wrong.
- `edit-world`: the map, lighting or placed models in `world/`: building them in Studio through its MCP, looking at them, syncing Studio's edits back.
- `drive-studio`: playing the game in real Studio: characters, physics, its output, a screenshot.
- `release`: preparing a release or a publish.
- `upgrade`: a Renovate update, a `*.baseplate-new` file, a failing `agent-files` check, a tool or package update.

## Where code goes

Code in `src/` sits in four layers, and a module requires only down: `app`, then `features`, then `game`, then `platform`. The check reads every `require` through `sourcemap.json` and fails on anything else.

- `app/`: the entry scripts: `app/server/Main.server.luau` starts every service, a module named `…Service` in a `server/` folder, and `app/client/Start.luau` (which `Main.client.luau` runs) every controller, a module named `…Controller` in a `client/` folder, each by calling its `start` function: lower layers first (`platform`, then `game`, then `features`). They find them by name (`platform/loader`), so a new one starts without being listed. It may require every layer. The game starts with no UI root; until `app/client/App.luau` exists, `.agents/skills/build-ui/SKILL.md` shows how to add one.
- `features/<feature>/`: what the game could ship without: a shop, quests, a season. Its service is `server/<Name>Service.luau` and its controller `client/<Name>Controller.luau`, each a module with a `start` function. It may require `game`, `platform` and other features, but the features never require each other in a cycle.
- `game/<system>/`: the always-on systems: platform singletons (the one `ProcessReceipt`, the player's saved data), what features build on (currency, teams) and concepts several features write. It never requires a feature or `app`.
- `platform/<module>/`: game-agnostic Roblox code that would move unchanged to another game: network middleware, sound playback, UI primitives. It requires none of the other layers.

A feature or a system? Delete the folder: if the game still works, it's a feature; if other code breaks, it belongs in `game/`.

Inside a feature or module, and in `app/`, the folder a file sits in decides where it runs, and its path in the game: `ServerScriptService.<layer>.<name>`:

- `server/`: only on the server, never sent to clients: `ServerScriptService.features.<feature>`. Rules, validation and secrets go here.
- `client/`: only on the player's device: `StarterPlayerScripts.features.<feature>`, copied into each player.
- `shared/`: both: `ReplicatedStorage.Shared.features.<feature>`. It can't require `server/` or `client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

Name each file after what it holds: `InventoryService.luau`.

Require by instance path, the way `rogen where <file>` prints it: `require(ReplicatedStorage.Shared.features.shop.ShopNetwork)`.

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
- Characters, physics, collisions or real DataStore limits, which ree doesn't emulate: an engine spec, `<Name>.engine.spec.luau`, run in real Roblox by `mise run test:engine`.

A failing test's trace names the instance and the file: `ServerScriptService.features.shop.ShopService.spec:22 → src/features/shop/server/ShopService.spec.luau:22`.

## UI

Vide from `ReplicatedStorage.Packages.Vide`. Look at each component's picture: `mise run ui` renders its story offline.

## World and Studio

The map and lighting live in `world/` as files; luau-lsp types them from `sourcemap.json`, so `workspace.SpawnLocation` is a `SpawnLocation` and a part that isn't there fails the check. Each instance is an `.rbxm`, one `Model` per area or asset. Build and change them in Studio through its MCP, and sync the edits back (`.agents/skills/edit-world/SKILL.md`); read one with `rbx-merge textconv <file>`, and review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

`world/` maps `Workspace`, `Lighting`, `ReplicatedStorage.Assets`, `ServerStorage`, `StarterGui`, `StarterPack`, `StarterPlayer` (its settings and `StarterCharacter`; the code owns `StarterPlayerScripts`), `SoundService`, `Teams`, `TextChatService` (its settings) and `MaterialService`. Put what clients need (tools, effects, UI templates) in `ReplicatedStorage.Assets`, what only the server needs in `ServerStorage`, and UI designed in Studio in `StarterGui`. The rest of `ReplicatedStorage` is the code's (shared code, packages), so `mise run sync` refuses, and lists them, when the saved place holds instances neither maps: move them under a mapped folder, or map their service in `world/default.project.json`. Each direct child of a mapped folder is its own file, so names there must be unique; group what repeats in a `Model` or `Folder`. The check also fails on a part or model built twice in the same place, a part that would fall when the game starts (not anchored, nor welded to an anchored part; one meant to move by physics gets the attribute `Physics` = `true`), and a part below the height Roblox deletes parts at.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances through the components pattern), while server code indexes the world directly, as the generated types allow. A model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present).

## Luau gotchas

luau-lsp and Selene catch most mistakes. These they don't explain:

- `#` is unreliable on a table with `nil` holes: setting an array element to `nil` leaves a hole, so remove it with `table.remove`.
- Only `nil` and `false` are falsy: `0` and `""` are true.
- A function passed to `pcall` must return the same types on every path; `pcall` returns `ok`, then those values or the error.
- Calling `(given or fallback)(x)` fails as a call on a union type: assign the function to a local typed as one function type, `local check: (Model) -> boolean = given or fallback`, then call that.

## Player data

This game has no data library yet. To save players' data, suggest ProfileStore (`lm-loleris/profilestore`, in `wally.toml`'s `[server-dependencies]`) to the user rather than calling `DataStoreService` by hand: saving written by hand loses data when a player joins a second server before the first saved, or a write fails, which ProfileStore's session locking and retries prevent. Put the one place that loads and saves each player's data in `game/`, as a system the features build on.

## Packages

The game's Roblox packages come from Wally: add one to `wally.toml` under `[dependencies]` (shared), `[server-dependencies]` (server only, in `ServerScriptService.ServerPackages`) or `[dev-dependencies]` (tests and stories, in `ReplicatedStorage.DevPackages`), pinned exactly (`Name = "scope/name@=1.2.3"`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. The tools written for Node (Rogen, rbx-forge, jest-roblox, Biome) are in `package.json`, added with `pnpm add -D`; pnpm installs only versions published at least two weeks ago.

## Releases and updates

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. Read `.agents/skills/release/SKILL.md` to prepare one. After the user has published to dev, `mise run errors -- <version>` reads the new errors, with stack traces, with a read-only key.

## Writing for people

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
