# my-game

A Roblox game in Luau: Rojo serves it, Wally brings the packages, and luau-lsp type-checks it in strict mode against every instance in the game. Vide draws the UI.

## The game
<!-- kit -->

Not filled in yet: who plays it, and what is never given up. Offer to write it here, in a few lines, from what the user asks for.

## Look it up, don't recall it
<!-- kit -->

What you remember of Luau's type system, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions:

- Roblox API: search `.luau-lsp/globalTypes.d.luau` for the class or member, as luau-lsp types it. For what it does, read its page on create.roblox.com: add `.md` to a page's link for Markdown, and start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- Luau itself (types, generics, `--!strict`, string interpolation): https://luau.org, and https://luau.org/typecheck for the type checker.
- Vide: https://centau.github.io/vide/ (a crash course, then the API), and its source in `Packages/_Index/centau_vide@*/vide/src/`. <!-- when: starter=true -->
- Any other package: its folder under `Packages/_Index/` (or `ServerPackages/`, `DevPackages/`): the `README.md` when there is one, and the types its source exports. <!-- when: tools.wally=true -->
- Other tools: `<tool> --help`, and the skills below for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, starts the game and fails on an error in its first seconds, and runs the tests and UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you. After each file you write, from an edit tool or the shell, they hand you the problems left in it, and say nothing when it has none; an import of a file that isn't there yet, or a name nothing uses, waits until you stop. When you stop, on each commit, and on a push of something it hasn't passed on, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, starts the game and fails on an error in its first seconds, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you. After each file you write, from an edit tool or the shell, they hand you the problems left in it, and say nothing when it has none; an import of a file that isn't there yet, or a name nothing uses, waits until you stop. When you stop, on each commit, and on a push of something it hasn't passed on, they run the whole check and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- **Play what you changed before you say it works.** `mise run play` runs the game offline in seconds, its server and one player, and saves a picture of the screen: look at it. Give it actions to walk, click, touch a part and run code (`mise run play -- --help` lists them, and `mise run doc play` says how to get to the moment you want; a game with several places takes the place's name first). When the user flagged a moment while playing ("look at my flag"), `mise run play --flag` puts you back there.
- **To look at one thing your code makes**, a model or an effect, don't play until it shows up: `mise run render --script build/look.luau` pictures what that script builds with the game's modules, and `--moments 6` how it moves. So `render` to look at a thing, `play` to try the game, a test for numbers. <!-- when: starter=true -->
- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run lint <files>` for the linters' problems, `mise run test shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui --filter <name>` for one story's picture. <!-- when: starter=true -->
- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run lint <files>` for the linters' problems. <!-- when: starter=false -->
- When a rule in this file is in the way of the task, say so and ask the user: don't break it quietly, and don't bend the task around it.
- A check or test that says it didn't finish has neither failed nor passed: the machine was busy. Change nothing for it, and run it again.
- If a tool isn't found, run it as `mise x -- <tool>`. When a task won't start or the setup looks broken, run `mise run doctor` first: it prints the command that fixes each problem.
- The tasks run Baseplate's tooling, in `.baseplate/tooling/`: read it when a check's message isn't enough, but don't change it (a hook stops edits there, and `mise run upgrade` replaces it whole). To change what the game checks, ask the user: a task can be overridden in `mise.toml`.
- `mise run dev` opens the user's Studio on the world and syncs the code into it. <!-- when: managed=full -->
- `mise run dev` serves the code to Studio, where the user connects Rojo's plugin. <!-- when: managed=partial -->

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

Code in `src/` sits in three folders, one for the side it runs on, and Rojo mounts each on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`, copied into each player.
- `src/shared/`: both: `ReplicatedStorage.Shared`. It can't require `src/server/` or `src/client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`. `src/client/App.luau` is the UI root, which `Ui.client.luau` mounts.

A `.server.luau` file is a Script and a `.client.luau` file a LocalScript: Roblox runs each when the game starts, so nothing lists them. Any other `.luau` file is a ModuleScript, which runs when something requires it.

Require by instance path, which is the file's path under its side folder: `require(ReplicatedStorage.Shared.playerdata.PlayerData)` is `src/shared/playerdata/PlayerData.luau`.

## Server and client

The server takes what clients send only through Remo remotes ([Remo](https://github.com/littensy/remo); its API and types are in `Packages/_Index/littensy_remo@*/remo/src/types.luau`, as it has no README), and the check fails on a remote that takes it without validators and a throttle: `buy = Remo.remote(t.string).middleware(Remo.throttleMiddleware(1))`. Validators drop calls with the wrong arguments and the throttle drops floods; the server still checks each request (ownership, cost, cooldowns), since a client can send anything.

## Tests

`mise run test` runs them offline in r-engine, an emulated Roblox engine, in a few seconds. Most changes need no new one: the `write-tests` skill says which to keep. Pick the kind by what you test:

- A rule in the code: a spec, `<Name>.spec.luau` beside the code, with Jest from `ReplicatedStorage.DevPackages.JestGlobals`.
- A client's request through the real server and remotes: an end-to-end test, `tests/e2e/<feature>.luau`.
- What r-engine doesn't emulate (it names the member, or a wait never ends) or real DataStore limits: an engine spec, `<Name>.engine.spec.luau`, run in real Roblox by `mise run test:engine`.

## UI

Vide from `ReplicatedStorage.Packages.Vide`. Look at each component's picture: `mise run ui` renders its story offline.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; luau-lsp types them from `sourcemap.json`, so `workspace.SpawnLocation` is a `SpawnLocation` and a part that isn't there fails the check. Each instance is an `.rbxm`. Build and change them in Studio through its MCP, and `mise run save` the edits (`.agents/skills/edit-world/SKILL.md`). Without Studio, don't read that skill: make what the feature needs from code when the server starts, and tell the user. To see what's in a model, `rbx-merge textconv <file>`; review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run save` run are in the edit-world skill.

`Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout), while server code indexes the world directly, as the generated types allow.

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

State the UI shows lives in Charm signals, from `ReplicatedStorage.Packages.Charm`: `Charm.signal(0)` returns a getter and a setter. Derive values with `Charm.computed`, and react to changes outside UI with `Charm.effect` or `Charm.subscribe`. UI reads a signal with `useAtom(getter)` from `ReplicatedStorage.Packages.VideCharm`, which gives a Vide source that follows it. Charm's API is its README, `Packages/_Index/littensy_charm@*/charm/README.md`.

The server sends a client its signals with CharmSync (`ReplicatedStorage.Packages.CharmSync`): `CharmSync.server.addSignalsToClient(player, { name = getter })` on the server and `CharmSync.client.addSignals({ name = setter })` on the client, as the player's data does.

A spec can't require a module that loads Charm: Jest refuses the string requires inside it. Keep a rule in a module of its own, as `src/server/coins/Payout.luau` does, and test that; test what the signals do end to end.

## Packages
<!-- kit -->

The game's Roblox packages come from Wally: add one to `wally.toml` under `[dependencies]` (shared), `[server-dependencies]` (server only, in `ServerScriptService.ServerPackages`) or `[dev-dependencies]` (tests and stories, in `ReplicatedStorage.DevPackages`), pinned exactly (`Name = "scope/name@=1.2.3"`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=true -->
This project has no Roblox packages yet. They come from Wally, which adds tools and a mount, so propose it to the user first. Then pin the tools `github:UpliftGames/wally` and `github:JohnnyMorganz/wally-package-types` in `mise.toml` (`mise latest <tool>` prints the version), run `mise lock` and `mise install`, and add a `wally.toml` with the packages under `[dependencies]` pinned exactly (`Name = "scope/name@=1.2.3"`), and `Packages` to `default.project.json` as `ReplicatedStorage.Packages` (`{ "$path": "Packages" }`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=false -->

The tools written for Node (rbx-forge and the rest) are Baseplate's own, in `.baseplate/tooling`, which `mise run upgrade` replaces.

## Releases and updates
<!-- kit -->

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. `mise run doc publishing` says how the game is published. After the user has published to dev, `mise run errors <version>` reads the new errors, with stack traces, with a read-only key.
