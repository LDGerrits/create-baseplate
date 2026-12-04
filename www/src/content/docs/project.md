---
title: The project
description: Where code goes, adding a feature, and the rules the code follows.
---

This page describes a TypeScript game with `--layout rogen`, where a feature is one folder; by default Rojo's standard folders put the side first (`src/server/features/<feature>/`), with the same layers and rules (see [folder layout](/layout/)). A Luau game has the same shape in Luau's names (`src/features/<feature>/server/`, and the same four layers), with plain modules for services and controllers and remotes declared with Remo: see [Luau games](/luau/).

## Where code goes

Code in `src/` sits in four layers, and imports only go down:

- `app/`: the entry scripts and the UI root. In TypeScript, `server/runtime.server.ts` and `client/runtime.client.tsx` start Flamework, with every service, controller and component found by its file's name, and the client's mounts the UI; in Luau, `client/Ui.client.luau` mounts the UI, and each system starts from a script of its own. It may import every layer.
- `features/<feature>/`: what the game could ship without, such as a shop or a season. It may import `game`, `platform` and other features, but never in a cycle between feature folders.
- `game/<system>/`: the always-on systems: the player's saved data, what features build on, concepts several features write. It never imports a feature or `app`.
- `platform/<module>/`: game-agnostic Roblox code that would move unchanged to another game. It imports none of the others.

To tell a feature from a system, delete the folder: if the game still works it was a feature. The children of `game/` and `platform/` are named folders, with no loose files and no `util(s)` or `lib(s)`. Inside a feature or module, and in `app/`, the folder a file sits in decides where it runs:

- `server/`: only on the server, never sent to clients.
- `client/`: only on the player's device.
- `shared/`: both. It can't import server or client code.

Side folders sit only at `app/<side>/` and `<layer>/<module>/<side>/`. `mise run check` fails on anything else: ESLint on an import that goes up, the source check on a cycle between features, a file outside a side folder or a folder under `src/` that is no layer, each with the next move in its message.

Code meets in three ways: a direct import by default; a registry in `game/` when one owner has many contributors, so `game/` never imports a feature; and a typed signal the emitter exports, for a fact others react to. Never a string-keyed event bus.

## Adding a feature

A feature is a folder with a service in `server/` and, if the client takes part, a controller in `client/`. In TypeScript the entry scripts start them by name (`<name>-service.ts` and `<name>-controller.ts`), so a new one is never listed or imported anywhere; in Luau a script beside each starts it (`<Name>.server.luau`, `<Name>.client.luau`). In a multi-place game the feature goes in `projects/common/src/` for every place, or in a place's own `src/`. The `add-feature` skill walks an agent through it:

1. Network events in `shared/<feature>-network.ts`.
2. A Flamework service in `server/` and, if the client takes part, a controller in `client/`.
3. UI as a React component in `client/`, with a story.
4. A spec for the service, and an end-to-end test for each request a client sends. The check fails on a service with no spec, a feature with remotes and no end-to-end test, and a component with no story.

## The rules

The check holds two kinds of rules. The safety rules below always run. The template's conventions, `layers` (the four layers and their order), `naming`, `startByName`, `specs` (a spec beside each service), `stories` (a story beside each component) and `e2e` (an end-to-end test for each feature whose clients send remotes), are set in `.baseplate/project.json`'s `rules`: a starter game has `layers`, `naming` and `startByName` (TypeScript only) on and `specs`, `stories` and `e2e` off until it turns them on (`"rules": { "specs": true }`), and turns any off the same way (`"naming": false`). A failure names its rule, an unknown name fails the check, and the check's last line lists what is off. Agents can't turn a rule off themselves: a hook stops the edit, so that stays a person's call.

- **Never trust the client.** Clients ask; services decide, and check every request. `mise run check` fails on a client-to-server event or function the server takes without middleware: give it rate-limiting middleware (the `add-feature` skill's `rateLimit`, which the game's first request adds), or mark its handler `// trusts-client: <why>`. A rate limit is a floor; the service still checks the request.
- **Services own server state.** Other code calls their methods.
- **Controllers run the client side** and keep what the UI shows.
