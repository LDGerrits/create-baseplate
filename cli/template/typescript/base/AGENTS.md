# my-game

A Roblox game in TypeScript: roblox-ts compiled by Sloptor, placed in the game by Rogen, with Flamework for services and controllers and React for the UI. The code runs as Luau, not JavaScript (see roblox-ts is not JavaScript).

Read this file on its own: printed with other files in one command, it is cut off in the middle.

## Look it up, don't recall it
<!-- kit -->

What you remember of roblox-ts, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `node_modules/@rbxts/types/include/generated/None.d.ts` for the class or member. Each has a doc comment and a `create.roblox.com` link; add `.md` to that link for the page as Markdown. Start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- roblox-ts's own types (`Promise`, arrays, maps): `node_modules/@rbxts/compiler-types/types/`.
- Flamework: the `.d.ts` files in `node_modules/@flamework/core/out/` and `node_modules/@flamework/networking/out/` (events, functions, middleware). <!-- when: starter=true -->
- React: `node_modules/@rbxts/react/README.md` (how React Lua differs) and `src/index.d.ts`; its hooks in `node_modules/@rbxts/pretty-react-hooks/README.md`. <!-- when: starter=true -->
- Any other package: its `README.md` and `.d.ts` files in `node_modules/<name>/`.
- Rogen: `rogen doc <topic>` and `rogen help <command> --json`. <!-- when: generator=rogen -->
- Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

Before you change something, look at what's there: the code that calls it, where it lands (`rogen where <path>`), and for the map its file in `world/`. <!-- when: generator=rogen -->
Before you change something, look at what's there: the code that calls it, and where it lands (`mise run where <path>`). <!-- when: generator=none, starter=false -->
Before you change something, look at what's there: the code that calls it, where it lands (`mise run where <path>`), and for the map its file in `world/`. <!-- when: generator=none, starter=true -->

Where this file and the code disagree, the code is right: follow it, and say so when you report back.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats, compiles, lints (applying the fixes ESLint can make), builds the place, and runs the tests and renders the UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats, compiles, lints (applying the fixes ESLint can make), builds the place, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you: after each file you write, from an edit tool or the shell, they hand you the problems left in that file, and say nothing when it has none (not in Cursor, which shows that output to no one), and when you stop, and on each commit, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- For one question, narrower commands answer sooner: `mise run compile` for type errors, `mise run test -- shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui -- --filter <name>` for one story's picture. They print only their own result: the packages, generated files and compiling they need first run silently, and show their output only when they fail. <!-- when: starter=true -->
- For one question, a narrower command answers sooner: `mise run compile` for type errors. It prints only its own result: the packages, generated files and compiling it needs first run silently, and show their output only when they fail. <!-- when: starter=false -->
- Some of the check's rules are this template's conventions, each named in its failure: `layers`, `naming` and `startByName` are on; `specs`, `stories` and `e2e` are off until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Follow the ones that are on, and don't turn one off yourself (a hook stops it): fix what it reports, or ask the user. A spec for each service and a story for each component are how this game is tested either way. The safety rules are always on. <!-- when: starter=true -->
- The check's safety rules, such as which side code runs on, are always on; its conventions are off here until `.baseplate/project.json` turns them on (`"rules": { "specs": true }`). Don't turn one on or off yourself (a hook stops it): fix what the check reports, or ask the user. <!-- when: starter=false -->
- The project's tools come from mise: `rogen`, `forge`, `ror`, `ree`, `rojo`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rogen where <path>`, and so on for the commands below and in the skills. <!-- when: starter=true -->
- The project's tools come from mise: `forge`, `rojo`, `lune` and the rest are on the PATH in Claude Code's shell (a hook adds them when the session starts) and wherever your shell activates mise. Elsewhere, run them as `mise x -- rojo --help`, and so on for the commands below and in the skills. <!-- when: starter=false -->
- When a tool is missing, a task won't start or something in the setup looks broken, run `mise run doctor` before anything else: it checks the tools, packages, generated files, commit hook, `.env` keys and Studio, and prints the command that fixes each problem (`--json` for tools).
- The tasks run Baseplate's tooling, in `.baseplate/tooling/` (its scripts, and the hooks' code). Read it when a check's message isn't enough, but don't change it: a hook stops edits there, and `create-baseplate sync` replaces it whole. To change what the game checks, ask the user: the rules are in `.baseplate/project.json`'s `rules`, and a task can be overridden in `mise.toml`.
- `mise run dev` serves the code to Studio: it is the "serve script" that Rogen's section below refers to. <!-- when: generator=rogen -->
- `mise run dev` compiles on save and serves the code to Studio, where the user connects Rojo's plugin. <!-- when: generator=none -->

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

Code in `src/` sits in four layers, and imports only go down: `app`, then `features`, then `game`, then `platform`. The check fails on anything else.

- `app/`: the entry scripts and the UI root. `app/server/main.server.ts` starts every Flamework service and component in a file named `<name>-service.ts` or `<name>-component.ts` in a `server/` folder, and `app/client/main.client.ts` every controller and component in a `client/` folder named `<name>-controller.ts` or `<name>-component.ts`: their `Flamework.addPathsGlob` patterns find them by file name, so a new one starts without being imported. It may import every layer.
- `features/<feature>/`: what the game could ship without: a shop, quests, a season. Its service is `server/<name>-service.ts` and its controller `client/<name>-controller.ts`. It may import `game`, `platform` and other features, but the features never import each other in a cycle.
- `game/<system>/`: the always-on systems: platform singletons (the one `ProcessReceipt`, the player's saved data), what features build on (currency, teams) and concepts several features write. It never imports a feature or `app`.
- `platform/<module>/`: game-agnostic Roblox code that would move unchanged to another game: network middleware, sound playback, UI primitives. It imports none of the other layers.

A feature or a system? Delete the folder: if the game still works, it's a feature; if other code breaks, it belongs in `game/`.

Inside a feature or module, and in `app/`, the folder a file sits in decides where it runs:

- `server/`: only on the server, never sent to clients. Rules, validation and secrets go here.
- `client/`: only on the player's device.
- `shared/`: both. It can't import `server/` or `client/` code; ESLint enforces the sides.

Name each file after what it holds: `inventory-service.ts`.

Code meets in three ways. Import directly by default: a feature imports the service it needs. When one owner has many contributors, put a registry in `game/`: the one `ProcessReceipt` handler lives there, and each feature registers its product handlers with it, so `game/` never imports a feature. For a fact that others react to, the emitter exports a typed signal that listeners subscribe to, a `Signal` from `@rbxutil/signal`: `readonly changed = new Signal<[player: Player, coins: number]>();`. Never a string-keyed event bus.

## Server and client

- **Never trust the client.** Clients ask; services decide. Check every request on the server: rate limits, ownership, cost, distance, cooldowns. Flamework checks the types of remote arguments, not whether the request is allowed. Limit how often each client-to-server remote may come with `rateLimit` (events) or `rateLimitFunction` from `src/platform/network/server/rate-limit.ts`; the `add-feature` skill shows one.
- **Services own server state.** Only a service changes its state; other code calls its methods. Depend on another service through the constructor: `constructor(private readonly data: PlayerDataService) {}`.
- **Controllers run the client side.** A controller handles input and the server's events and keeps what the UI shows; the root component subscribes to it.
- **Clean up what you start.** What lives as long as something else (a tagged part, a player, a round) goes in a `Janitor` from `@rbxts/janitor`: its connections, the threads `task.delay` returns, the instances it made. Destroy the Janitor when that thing ends. Connections to an instance end when it is destroyed.

## Tests

`mise run test` runs them offline in ree, an emulated Roblox engine, in a few seconds. Pick the kind by what you test:

- A service's rules and decisions: a spec, `<name>.spec.ts` beside the code. Pass time in as a parameter (`now`, see `.agents/skills/write-tests/SKILL.md` for which clock) so the spec doesn't wait.
- A client's request through the real server and remotes: an end-to-end test, `tests/e2e/<feature>.luau`.
- Physics (a character's walk or fall), `Touched`, a Humanoid that isn't a player's character, or real DataStore limits, which ree doesn't emulate: an engine spec, `<name>.engine.spec.ts`, run in real Roblox by `mise run test:engine`. A player's character, and its Humanoid's damage and death, ree does emulate: test them end to end.

## UI

React from `@rbxts/react`. Look at each component's picture: `mise run ui` renders its story offline.

The game's look lives in `src/platform/ui/client/`: `theme.ts` (colours, fonts, text sizes, corners) and the primitives built on it, `Text`, `Panel` and `Button`, each with its story. Build screens from them rather than raw instances, so every screen looks the same and a restyle is one edit to `theme.ts`. Size in rem, not pixels: `const rem = useRem()`, then `UDim2.fromOffset(rem(12), rem(3))`, so the UI fits a phone as well as a monitor. Animate with Ripple's springs (`springs.ts`) through `useMotion` from `@rbxts/pretty-react-hooks`, which drive bindings, so nothing re-renders. Wrap each screen in the root in an `ErrorBoundary`, so one that throws leaves the others on screen.

Sound plays through `src/platform/sound/client/sound.ts`, in one of three sound groups, `"Effects"`, `"Music"` or `"UI"`: `playSound(id, "Effects")`. Music plays one looped track at a time, which `stopSounds("Music")` ends. A settings screen sets each group's volume with `setVolume`. The button already clicks in the UI group.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; code reaches them through the types in `src/world.d.ts`, such as `Workspace.SpawnLocation`. Each instance is an `.rbxm`, one `Model` per area or asset. Build and change them in Studio through its MCP, and sync the edits back (`.agents/skills/edit-world/SKILL.md`); read one with `rbx-merge textconv <file>`, and review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run sync` run are in the edit-world skill.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances through the components pattern), while server code indexes the world directly, as the generated types allow. A model the client must have whole gets `ModelStreamingMode` `Atomic` (streams in whole) or `Persistent` (always present).

## roblox-ts is not JavaScript
<!-- kit -->

The compiler and ESLint catch the differences (`null`, `.length`, truthiness, `for...in`, JavaScript's globals), and the check names the fix for the ones their messages don't explain.
To check an instance and its children at runtime, let Flamework build the check from a type: `Flamework.createGuard<Model & { Humanoid: Humanoid }>()`. <!-- when: starter=true -->

## Luau in a TypeScript game

A hand-written `.luau` module in `src/` is copied to `out/` as it is, and TypeScript imports it through a `.d.ts` beside it that declares what it returns: give each one that, and a spec that calls it through those types. The check formats, lints and type-checks it (`mise run doc roblox-ts`).

## Player data

This game has no data library yet. To save players' data, suggest ProfileStore to the user, which `mise run add -- --data profilestore` adds (Lapis is `--data lapis`), rather than calling `DataStoreService` by hand: saving written by hand loses data when a player joins a second server before the first saved, or a write fails, which ProfileStore's session locking and retries prevent. It brings the system that loads and saves each player's data, in `game/`, with its specs, and the one handler of developer product purchases.

## Packages
<!-- kit -->

A library the starter offers as an add-on (player data, state, the UI library, components, Asphalt) comes in with `mise run add -- --<question> <choice>` instead, which brings the game's code for it as a new game would have it, and keeps your changes; `mise run add` lists them. Ask the user before you change one. <!-- when: starter=true -->
Add one with `pnpm add <name>` (`-D` for build tools). pnpm installs only versions published at least two weeks ago; when it refuses one, pick an older version.
If the package's scope is new, such as `@rbxts-js`, mount it under `ReplicatedStorage.rbxts_include.node_modules` in `default.rogen.json` and add it to `typeRoots` in `tsconfig.json`, like the existing scopes. <!-- when: generator=rogen -->
If the package's scope is new, such as `@rbxts-js`, mount it under `ReplicatedStorage.rbxts_include.node_modules` in `default.project.json` and add it to `typeRoots` in `tsconfig.json`, like the existing scopes. <!-- when: generator=none -->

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
