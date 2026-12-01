## Where code goes

This game has several places: each place is a folder in `projects/`, and the code they share is `projects/common/src`.

- `projects/common/src/`: the layers' folders for what several places use: `features/<feature>/`, `game/<system>/` and `platform/<module>/`.
- `projects/<place>/src/`: what only that place has. Its `app/` holds the entry scripts, which start every service, controller and component the place has, shared ones included, by file name. Its own features, systems and modules sit beside `app/`, in the same layers.
- The shared code's specs and end-to-end tests run in the `game` place only (its `tsconfig.game.json` compiles them; the others exclude them), so each runs once. Put a test of shared code in `projects/game/tests/e2e/`, and a test of one place's own code in that place.
- Each place has its own `default.rogen.json` (`sourcePaths` `["../common/src", "src"]`), `tsconfig.json`, `world/` (its map, typed in its own `src/world.d.ts`), `tests/e2e/` and forge config. Shared code can't use one place's world types.
- `projects/common/world/`: the world every place shares, merged into each place's: `ReplicatedStorage/Assets` (a library of assets), `ServerStorage` (props) and `MaterialService`. A place's own assets and props go in its folders under them, `Assets.<Place>` and `ServerStorage.<Place>` (`projects/<place>/world/ReplicatedStorage/Assets/<Place>/` and `.../ServerStorage/<Place>/`); Workspace, Lighting and the other services are each place's own, since each has its own map. The two worlds never claim one key: a service or folder is mapped in one of them, or each gives it its own children, as the place folders do; `mise run generate` fails otherwise, and names the node. Studio opens a place built from both (`projects/<place>/world.project.json`, generated), and `mise run sync <place>` writes an edit to the folder of the node it is in: what Studio puts directly under `Assets`, `ServerStorage` or `MaterialService` goes to the shared world, so put a place's own in its folder.
- To send players to another place, teleport them by its name on the server: `places.teleport([player], "lobby")`, from `projects/common/src/platform/places/server/places.ts`, which retries a failed teleport as Roblox advises; `places.idOf("lobby")` gives a place's ID. Never write an ID down: each place has another ID in dev, stable and prod, and the module looks it up in the experience. A place's name there must be its folder's name in `projects/`, in every experience the game is published to; the user sets it in the place's settings on the Creator Hub when adding the place, and the lookup fails, naming the places the experience has, until they match. ree emulates neither `AssetService` nor `TeleportService`: a spec of code that teleports hands it a `Places` made with fakes, `new Places({ ... })`, as the module's own spec does.

The four layers sit in each source root, `projects/common/src` and `projects/<place>/src`, and imports only go down: `app`, then `features`, then `game`, then `platform`. A place may import the shared code; the shared code never imports a place, and a place never imports another. The check fails on any of them.

- `app/`: a place's entry scripts only, so only in `projects/<place>/src/app/`. It may import every layer.
- `features/<feature>/`: what the game could ship without. It may import `game`, `platform` and other features, never in a cycle between features.
- `game/<system>/`: the always-on systems and what features build on; it never imports a feature or `app`.
- `platform/<module>/`: game-agnostic code that would move unchanged to another game; it imports none of the others.

A feature or a system? Delete the folder: if the game still works, it's a feature; if other code breaks, it belongs in `game/`.

Inside a feature or module, and in `app/`, the folder a file sits in decides where it runs:

- `server/`: only on the server, never sent to clients. Rules, validation and secrets go here.
- `client/`: only on the player's device.
- `shared/`: both. It can't import `server/` or `client/` code; ESLint enforces the sides.

Code meets in three ways: a direct import by default; a registry in `game/` when one owner has many contributors (the one `ProcessReceipt` handler, with the features registering their product handlers), so `game/` never imports a feature; a typed signal the emitter exports, for a fact others react to. Never a string-keyed event bus.

`mise run check` builds, checks and tests every place; Studio commands name one: `mise run dev lobby`, `mise run sync lobby`. Name each file after what it holds: `inventory-service.ts`.

Each place compiles from its own `tsconfig.<place>.json` at the root (the place's `tsconfig.json` extends it, for editors) into `out/<place>/`; `mise run check` also type-checks the shared code on its own. `mise run test:engine` runs each place's specs in turn, in the one test place set in `.env`.
