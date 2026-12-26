# The starter games

Why the two templates are built as they are, beyond what their own `AGENTS.md` says.

## Layout

The code is mounted straight on Roblox's services, so a file's path on disk is close to its path in the game. Grouping by feature with Rogen was built and compared in agent trials: time, cost and failed checks were level, and this layout needs no extra tool and is the one Roblox developers know. Rogen, or any generator, still works through a `generate:before` task. The check therefore reads sides from the project file and asks for no folder names.

Those mounts need `"$ignoreUnknownInstances": true`. Without it, Rojo deletes the scripts someone keeps in that service in Studio.

In a multi-place game a place's own code is nested as `Place`, and what the places share keeps the path it has in a game with one place. Rojo can't merge two folders into one instance, and the shared code is the larger part, so that gets the short paths. The CLI rewrites Flamework's `addPathsGlob("src/…")` line by line for this. A call written another way is missed without an error, and a glob with braces (`{ts,tsx}`) matches nothing.

There used to be rules for structure too: names, a spec for each service, a story for each component. They were opinions, and they're gone. The one that stayed checks that Flamework loads every service, since one outside its globs never starts and nothing says so.

## One library for each job

Letting the user pick libraries was tried. Every example then needs a version for each combination, which rules out one complete game to learn from. Before you propose one of these again:

- **Signal** (Sleitnick) is the same version from the same source on npm and Wally. GoodSignal and LemonSignal weren't.
- **Remo** in Luau. Blink checks what a client sends by itself, which is a real advantage, but was between two incompatible versions. It would replace Remo and not sit beside it.
- **jest-lua 3.10** in Luau. Newer versions probe an API that r-engine doesn't have, which fails the run.
- **TypeScript 5.9.** `.github/renovate.json` says why not 6. typescript-eslint doesn't run on 7.

Asphalt (uploads images and sounds) and Bedrock (manages passes and products) were considered too, and Asphalt was once an option. The docs say how to add them. The starter has nothing to upload or sell, both need a key before they do anything, and each option was one more variant of every game to test.

## Luau's two type solvers

The Luau game pins the old solver and the roblox-ts game the new one. This is on purpose: under the new one, jest-lua 3.10's types reject every test. The solver is set in `.vscode/settings.json` and in the check (`analyze.ts`, `luau.ts`). Change both, or the editor and the check disagree.

## Player data

- **In roblox-ts, a field added without a migration kicks returning players**, and every other local check passes. That's why there's a spec that reads a fixed old save. In Luau, ProfileStore fills in what's missing.
- **`isPlayerData` accepts fields it doesn't know** (`t.interface`, not `strictInterface`). After an update, servers from before it kicked players whose save a new server had written. The migration has to be marked `backwardsCompatible` as well, and nothing catches it when that's forgotten. A misspelled field is now caught only by the types.
- **In Luau, CharmSync gets one key for each player.** It keeps one state per key for the whole server, so with a shared key the second player got the first one's coins.
- **In roblox-ts, the Reflex store asks for its state only while the game runs.** Otherwise a story that imports the store fires a remote in Studio's edit mode. Remo makes stand-ins there, so Luau doesn't need this.

## UI

- Sizes go through `rem` and not a `UIScale` at the root, which would scale the full-screen container with it.
- `Providers` is the only place that stacks contexts. `mount` is a building block of the UI, and with the providers inside it would import the game's store.

## Editors

- The game's `tsconfig.json` refers to the tooling's. Without that, VS Code puts the tooling and the root's config files in a project of its own making, without Node's types. This is also why a Luau game has a `tsconfig.json`.
- `files.exclude` lists only caches. It hides files from Quick Open and from Copilot too, so `out/` and `Packages/` stay visible.
- Wally's packages get a `.luaurc` that turns checking off, since the root's strict mode reaches them. It's removed before `wally-package-types` runs, which reads every file there.
