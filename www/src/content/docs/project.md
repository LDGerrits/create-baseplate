---
title: The project
description: Where code goes, and the rules the check holds code to.
---

This page describes a TypeScript game, in Rojo's standard folders, which put the side first (`src/server/shop/`; see [folder layout](/layout/)). A Luau game has the same shape in Luau's names, with plain modules for services and controllers and remotes declared with Remo: see [Luau games](/luau/).

## Where code goes

Code in `src/` sits by where it runs:

- `server/`: only on the server, never sent to clients.
- `client/`: only on the player's device.
- `shared/`: both. It can't import server or client code.

In TypeScript, `server/runtime.server.ts` and `client/runtime.client.tsx` start Flamework, with every service and controller found by its file's name (`<name>-service.ts`, `<name>-controller.ts`), and the client's mounts the UI root, `client/app.tsx`, inside `client/providers.tsx`. In Luau, a `.server.luau` or `.client.luau` script runs when the game starts, and `client/Ui.client.luau` mounts the UI. How you lay out the rest is up to you: the starter's one feature, coins, is an example, not a rule ([add-ons](/add-ons/)).

`mise run check` fails on a file that runs on the wrong side, ESLint on an import across the sides, each with the next move in its message.

## The rules

The check holds two kinds of rules. The safety rules below always run. The template's conventions, `naming` (file names in the template's case), `startByName` (every service and controller gets started), `specs` (a spec beside each service; in TypeScript, each with a public method), `stories` (a story beside each component; in TypeScript, each that draws) and `e2e` (an end-to-end test for each feature whose clients send remotes), are off until `.baseplate/project.json`'s `rules` turns one on (`"rules": { "specs": true }`). A failure names its rule, and an unknown name fails the check. Agents can't turn a rule off themselves: a hook stops the edit, so that stays a person's call.

The check also fails on what would let it pass without checking: a test file outside `tests/e2e/`, which nothing runs, and in Luau an empty test, a `.luaurc` that isn't strict, or `--!nocheck` without a `-- nocheck: <why>` above it. An adopted project keeps its own choices there.

- **Never trust the client.** `mise run check` fails on a client-to-server event or function the server takes without middleware (in Luau, a Remo remote without validators and a throttle): give it middleware that rate-limits it, or mark its handler `// trusts-client: <why>`. A rate limit is a floor; the server still checks each request.
