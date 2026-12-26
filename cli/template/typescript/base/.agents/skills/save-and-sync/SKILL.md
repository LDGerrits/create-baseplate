---
name: save-and-sync
description: How this game saves what players have, keeps state in the store, and lets client and server talk. Use when adding or changing anything that's saved, a slice, a selector, a remote, a service, or what players see of each other.
---

# Save and sync

What a player has goes one way round: a client asks through a remote, the service checks it and calls an action on the server's store, and the store both saves it and sends it to the client.

`CoinsService` (`src/server/coins/coins-service.ts`), which gives every player a coin a minute, is the example to follow or delete. `Coins` (`src/client/coins/coins.tsx`) shows them, and `tests/e2e/coins.luau` is its end-to-end test.

## The save

`PlayerDataService` (`src/server/player-data/player-data-service.ts`) loads each player's data with Lapis (`@rbxts/lapis`) when they join and saves it as it changes. A player whose data doesn't load is kicked to rejoin. Studio saves to a mock store, forgotten when the server stops.

To save something new, in `src/shared/player-data/player-data.ts`:

1. Add it to `PlayerData`, `DEFAULT_PLAYER_DATA` and `isPlayerData`. Lapis refuses data that `isPlayerData` doesn't accept, and the player is kicked.
2. Add a migration to `PLAYER_DATA_COLLECTION`'s `migrations` that gives it to data saved before. One that only adds a field is marked: `{ backwardsCompatible: true, migrate: ... }`, since servers from before a publish keep running, and kick a player whose newer save they can't load. Leave one that removes or changes a field unmarked, and tell the user to restart the old servers after publishing (Creator Dashboard, Server management, "Restart only servers with outdated versions"). An optional field that `isPlayerData` accepts as missing needs no migration.
3. Run `mise run test player-data`. `player-data.spec.ts` takes what the first version saved through every migration, and nothing else notices one that's missing. Leave its `FIRST_SAVE` as it is.

`isPlayerData` accepts fields it doesn't know, for those older servers. Keep it so.

## The store

- **What the server decides and players see**, such as a round's phase or a score, is a Reflex slice in `src/shared/slices.ts`. Change it on the server's store (`src/server/store.ts`): its broadcaster sends each action to every client, without a remote. An action on a client's store changes that client alone.
- **A slice only the client holds** joins the client's store (`src/client/store.ts`) alone; the `build-ui` skill shows one.
- **`playerData` goes only to its own player.** `ownPlayerDataAction` and `ownPlayerData`, beside the slice, filter it, so a field you add never reaches other clients.
- **An action on `playerData` takes the player's name first**, as `store.addCoins(player.Name, 1)` does. Otherwise clients get that change only with the full copy the broadcaster sends once a minute.
- **A selector returns a value the state holds**, not a table it makes, or the component renders again on every action. Derive one with `createSelector`.
- **The client reads the player's own data** with `usePlayerData()` (`src/client/player-data/use-player-data.ts`), as `App` does.

Reflex's API is its README, `node_modules/@rbxts/reflex/README.md`.

## Remotes

- **Each remote the server takes has middleware** that limits how often it may come, a `Networking.EventMiddleware`. The check fails without one.
- **The service checks everything else**: that the player has it, can pay for it, and isn't too early.
- **A service gets another through its constructor**: `constructor(private readonly shop: ShopService) {}`.
