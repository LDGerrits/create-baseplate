---
title: The project
description: Where code goes, adding a feature, and the rules the code follows.
---

This page describes a TypeScript game, in Rojo's standard folders, which put the side first (`src/server/shop/`; see [folder layout](/layout/)). A Luau game has the same shape in Luau's names, with plain modules for services and controllers and remotes declared with Remo: see [Luau games](/luau/).

## Where code goes

Code in `src/` sits by where it runs:

- `server/`: only on the server, never sent to clients.
- `client/`: only on the player's device.
- `shared/`: both. It can't import server or client code.

The game's own code sits in `src/server/`, `src/client/` and `src/shared/` directly. In TypeScript, `server/runtime.server.ts` and `client/runtime.client.tsx` start Flamework, with every service and controller found by its file's name, and the client's mounts the UI root, `client/app.tsx`, inside `client/providers.tsx`; in Luau, `client/Ui.client.luau` mounts the UI, and each system starts from a script of its own. An area of the game with several files of its own gets a folder in each side that has code for it: a shop would be `src/server/shop/`, `src/client/shop/` (its screens too) and `src/shared/shop/`, and the UI's building blocks, which know nothing of the game, are in `src/client/ui/`. A file stays flat until its area needs that.

`mise run check` fails on a file that runs on the wrong side, ESLint on an import across the sides, each with the next move in its message.

Code meets in two ways: a direct import by default, and a typed signal the emitter exports, for a fact others react to. Never a string-keyed event bus.

## Adding a feature

A feature is a service in `server/` and, if the client takes part, a controller in `client/`: flat in the side folders while it is small, or in a folder of its own in each side once it has several files. In TypeScript the entry scripts start them by name (`<name>-service.ts` and `<name>-controller.ts`), so a new one is never listed or imported anywhere; in Luau a script beside each starts it (`<Name>.server.luau`, `<Name>.client.luau`). In a multi-place game the feature goes in `projects/common/src/` for every place, or in a place's own `src/`. The `add-feature` skill walks an agent through it:

1. Network events in `shared/<feature>-network.ts`.
2. A Flamework service in `server/` and, if the client takes part, a controller in `client/`.
3. UI as a React component in `client/`, with a story.
4. A spec for the service, and an end-to-end test for each request a client sends. The check fails on a service with no spec, a feature with remotes and no end-to-end test, and a component with no story.

## The rules

The check holds two kinds of rules. The safety rules below always run. The template's conventions, `naming`, `startByName`, `specs` (a spec beside each service; in TypeScript, each with a public method), `stories` (a story beside each component; in TypeScript, each that draws) and `e2e` (an end-to-end test for each feature whose clients send remotes), are set in `.baseplate/project.json`'s `rules`: a starter game has `naming` and `startByName` on and `specs`, `stories` and `e2e` off until it turns them on (`"rules": { "specs": true }`), and turns any off the same way (`"naming": false`). A failure names its rule, an unknown name fails the check, and the check's last line lists what is off. Agents can't turn a rule off themselves: a hook stops the edit, so that stays a person's call.

The check also fails on what would let it pass without checking: a test file outside `tests/e2e/`, which nothing runs, and in Luau an empty test, a `.luaurc` that isn't strict, or `--!nocheck` without a `-- nocheck: <why>` above it. An adopted project keeps its own choices there.

- **Never trust the client.** Clients ask; services decide, and check every request. `mise run check` fails on a client-to-server event or function the server takes without middleware: give it rate-limiting middleware (the `add-feature` skill's `rateLimit`, which the game's first request adds), or mark its handler `// trusts-client: <why>`. A rate limit is a floor; the service still checks the request.
- **Services decide.** Other code calls their methods; where the game has a state library (Reflex or Charm), a service changes the state through it.
- **Controllers run the client side.** With a state library, what the UI shows lives there, never in a controller; without one, a controller keeps it and the UI subscribes.
