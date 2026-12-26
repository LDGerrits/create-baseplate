# my-game

A Roblox game in Luau: Rojo serves it, Wally brings the packages, and luau-lsp type-checks it in strict mode against every instance in the game. Vide draws the UI.

## The game
<!-- kit -->

Not filled in yet: what the game is, who plays it, and what it never compromises on. Offer to write it here, in a few lines, from what the user asks for.

## What goes wrong without a warning
<!-- kit -->

- **A saved field keeps its name and its type.** `Reconcile` only adds what's missing, and nothing you play offline holds an old save. Read `save-and-sync` (below) before you change what's saved. <!-- when: starter=true -->
- **A client can send anything.** Remo's validators check the types of what it sends, not whether it's allowed: the server checks who asks, what it costs and how often. <!-- when: starter=true -->
- **A client may not have a part of the world yet** (`Workspace` streams, `StreamingEnabled`), which offline play doesn't show. Client code waits for it, with `WaitForChild` and a timeout; server code indexes the world directly, as the generated types allow. <!-- when: managed=full -->
- **Other agents and their Studios may run on this machine.** Stop only what you started, by its process id, and don't close or clean up a Studio or a worktree you didn't open. Worktrees share one git stash: commit instead.

## Read first
<!-- kit -->

Before work in one of these areas, read its `.agents/skills/<name>/SKILL.md`: it has what the code can't tell you.

| Area | Read first |
| --- | --- |
| What's saved, the signals, and what client and server send each other: `playerdata/`, any network file or service | `save-and-sync` | <!-- when: starter=true -->
| Components, screens and their stories, and UI that looks wrong | `build-ui` | <!-- when: starter=true -->
| The map, lighting and placed models: `world/` | `edit-world` | <!-- when: managed=full -->
| The map, lighting and placed models, in the user's Studio | `edit-world` | <!-- when: managed=partial -->
| Making a 3D model: a prop, a building, anything parts can't show well | `make-models` | <!-- when: starter=true -->
| Making a 3D model: a prop, a building, anything parts can't show well | `make-models` | <!-- when: starter=false, managed=full -->
| Deciding on a test, writing one, or one that fails | `write-tests` | <!-- when: starter=true -->
| Deciding on a test, writing one, or one that fails | `write-tests` | <!-- when: starter=false, jestSpecs=true -->
| Something slow: lag, dropped frames, a costly script, screen or map | `improve-performance` |
| What `mise run play` can't answer: playing in real Studio, its output, a screenshot | `drive-studio` |
| A new create-baseplate, a `*.baseplate-new` file, a failing `agent-files` check, a tool or package update | `upgrade` | <!-- when: starter=true -->
| A `*.baseplate-new` file, a failing `agent-files` check, a tool or package update | `upgrade` | <!-- when: starter=false -->

## Where code goes

Code in `src/` sits in three folders, one for the side it runs on, and Rojo mounts each on its service, so a file's path under its folder is its path in the game (`mise run where <file>` prints it):

- `src/server/`: only on the server, never sent to clients: `ServerScriptService`. Rules, validation and secrets go here.
- `src/client/`: only on the player's device: `StarterPlayerScripts`, copied into each player.
- `src/shared/`: both: `ReplicatedStorage.Shared`. It can't require `src/server/` or `src/client/` code: the server's folders are empty on clients, and the check fails on client-visible code that reaches for `ServerScriptService` or `ServerStorage`.

`default.project.json` is written by hand and maps these folders and the packages; Rojo leaves alone the scripts you keep in Studio's `ServerScriptService` and `StarterPlayerScripts`, but where the map is in `world/`, syncing Studio's edits back stops on one, since syncback would drop it: move it into `src/server/` or `src/client/`. `src/client/App.luau` is the UI root, which `Ui.client.luau` mounts.

A `.server.luau` file is a Script and a `.client.luau` file a LocalScript: Roblox runs each when the game starts, so nothing lists them. Any other `.luau` file is a ModuleScript, which runs when something requires it.

Require by instance path, which is the file's path under its side folder: `require(ReplicatedStorage.Shared.playerdata.PlayerData)` is `src/shared/playerdata/PlayerData.luau`.

## Look it up, don't recall it
<!-- kit -->

What you remember of Luau's type system, this project's libraries and the Roblox API is likely out of date or wrong. Before you use an API you aren't sure of, read the docs that match the installed versions (a new worktree has no packages until `mise run install` or another task has run):

- Roblox API: search `.luau-lsp/globalTypes.d.luau` for the class or member, as luau-lsp types it. For what it does, read its page on create.roblox.com: add `.md` to a page's link for Markdown, and start from https://create.roblox.com/docs/llms.txt rather than guessing a URL.
- Luau itself (types, generics, `--!strict`, string interpolation): https://luau.org, and https://luau.org/typecheck for the type checker.
- Vide: https://centau.github.io/vide/ (a crash course, then the API), and its source in `Packages/_Index/centau_vide@*/vide/src/`. <!-- when: starter=true -->
- Any other package: its folder under `Packages/_Index/` (or `ServerPackages/`, `DevPackages/`): the `README.md` when there is one, and the types its source exports. <!-- when: tools.wally=true -->
- Other tools: `<tool> --help`, and the skills above for how this game uses them.
- How this game is set up (the check, tests, UI, the world, publishing, its keys): `mise run doc <topic>`, Baseplate's docs for the version this game came from; `mise run doc` lists the topics.

## Checking your work
<!-- kit -->

`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, starts the game and fails on an error in its first seconds, and runs the tests and UI stories the project has, in a few seconds, and prints only what failed. Hooks run it for you, on each file as you write it, when you stop, and on commit and push, and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=true -->
`mise run check` is the check: it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, starts the game and fails on an error in its first seconds, and runs the tests the project has, in a few seconds, and prints only what failed. Hooks run it for you, on each file as you write it, when you stop, and on commit and push, and hand you what failed. In a tool without hooks, run it yourself before you finish. <!-- when: starter=false -->

- **Play what you changed before you say it works.** `mise run play` runs the game offline in seconds, its server and one player, and saves a picture of the screen: look at it. Give it actions to walk, click, touch a part and run code (`mise run play --help` lists them, and `mise run doc play` says how to get to the moment you want; a game with several places takes the place's name first). When the user flagged a moment while playing ("look at my flag"), `mise run play --flag` puts you back there.
- **To look at one thing your code makes**, a model or an effect, don't play until it shows up: `mise run render --script build/look.luau` pictures what that script builds with the game's modules, and `--moments 6` how it moves. So `render` to look at a thing, `play` to try the game, a test for numbers. <!-- when: starter=true -->
- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run lint <files>` for the linters' problems, `mise run test shop` for the specs and end-to-end tests whose path matches (`-t <name>` for one test by name), `mise run ui --filter <name>` for one story's picture. <!-- when: starter=true -->
- For one question, narrower commands answer sooner: `mise run analyze` for type errors, `mise run lint <files>` for the linters' problems. <!-- when: starter=false -->
- When a rule in this file is in the way of the task, say so and ask the user: don't break it quietly, and don't bend the task around it.
- A check or test that says it didn't finish has neither failed nor passed: the machine was busy. Change nothing for it, and run it again.
- If a tool isn't found, run it as `mise x -- <tool>`. When a task won't start or the setup looks broken, run `mise run doctor` first: it prints the command that fixes each problem.
- The tasks run Baseplate's tooling, in `.baseplate/tooling/`: read it when a check's message isn't enough, but don't change it (a hook stops edits there, and `mise run upgrade` replaces it whole). To change what the game checks, ask the user: a task can be overridden in `mise.toml`.
- `mise run dev` opens the user's Studio on the world and syncs the code into it. <!-- when: managed=full -->
- `mise run dev` serves the code to Studio, where the user connects Rojo's plugin. <!-- when: managed=partial -->

## Tests

`mise run test` runs them offline in r-engine, an emulated Roblox engine, in a few seconds. Most changes need no new one. A rule in the code gets a spec, `<Name>.spec.luau` beside it; a client's request through the real server and remotes an end-to-end test, `tests/e2e/<feature>.luau`; and what r-engine doesn't emulate, or real DataStore limits, an engine spec, `<Name>.engine.spec.luau`, which `mise run test:engine` runs in real Roblox.

## World and Studio
<!-- kit -->

The map and lighting live in `world/` as files; luau-lsp types them from `sourcemap.json`, so `workspace.SpawnLocation` is a `SpawnLocation` and a part that isn't there fails the check. Each instance is an `.rbxm`. Build and change them in Studio through its MCP, and `mise run save` the edits (`.agents/skills/edit-world/SKILL.md`). Without Studio you can't build in it: make what the feature needs from code when the server starts, and tell the user. To see what's in a model, `rbx-merge textconv <file>`; review a change with `git diff` once `mise run install` has set up rbx-merge. Edit a file by hand only for a service's settings, in `world/*.project.json`.

Which services `world/` maps, where to put what (what clients need in `ReplicatedStorage.Assets`, the server's in `ServerStorage`), and the map checks the check and `mise run save` run are in the edit-world skill.

## Luau gotchas
<!-- kit -->

luau-lsp and Selene catch most mistakes. These they don't explain:

- `#` is unreliable on a table with `nil` holes: setting an array element to `nil` leaves a hole, so remove it with `table.remove`.
- Only `nil` and `false` are falsy: `0` and `""` are true.
- A function passed to `pcall` must return the same types on every path; `pcall` returns `ok`, then those values or the error.
- Calling `(given or fallback)(x)` fails as a call on a union type: assign the function to a local typed as one function type, `local check: (Model) -> boolean = given or fallback`, then call that.

## Packages
<!-- kit -->

The game's Roblox packages come from Wally: add one to `wally.toml` under `[dependencies]` (shared), `[server-dependencies]` (server only, in `ServerScriptService.ServerPackages`) or `[dev-dependencies]` (tests and stories, in `ReplicatedStorage.DevPackages`), pinned exactly (`Name = "scope/name@=1.2.3"`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=true -->
This project has no Roblox packages yet. They come from Wally, which adds tools and a mount, so propose it to the user first. Then pin the tools `github:UpliftGames/wally` and `github:JohnnyMorganz/wally-package-types` in `mise.toml` (`mise latest <tool>` prints the version), run `mise lock` and `mise install`, and add a `wally.toml` with the packages under `[dependencies]` pinned exactly (`Name = "scope/name@=1.2.3"`), and `Packages` to `default.project.json` as `ReplicatedStorage.Packages` (`{ "$path": "Packages" }`), then run `mise run install`; its types come with it. Find a package and its versions at https://wally.run. <!-- when: tools.wally=false -->

The tools written for Node (rbx-forge and the rest) are Baseplate's own, in `.baseplate/tooling`, which `mise run upgrade` replaces.

## What to write down
<!-- kit -->

Most changes need no words beside the code: agents can read it, and whatever repeats it goes out of date.

- **How to work on one area**, and the traps its code doesn't show, go in a skill: `.agents/skills/<name>/SKILL.md`, a row in the table above, and a rule in `.claude/rules/<name>.md` whose `paths` are the area's folders, as the rules there have. Without the rule, nothing brings the skill up.
- **A lasting decision** goes in `docs/internals/`, a page for each subject: why something is the way it is across files, and which other way was rejected and why. Before you propose another way of doing something, look there: it may have been tried.
- **When something in either is no longer true, rewrite or remove it in the same change.** Don't add an account of what's new beneath it, and don't keep a log.
- **What one change did** goes in its commit or pull request. Plans, research and notes to yourself aren't committed.

## Releases and updates
<!-- kit -->

You make a release ready and the user ships it: a hook stops `mise run publish`, Studio's Open Cloud tools and Luau run in Studio that reaches the live game's data. `mise run doc publishing` says how the game is published. After the user has published to dev, `mise run errors <version>` reads the new errors, with stack traces, with a read-only key.
