---
"create-baseplate": minor
---

A TypeScript game's player data has one `PlayerDataService` whatever the library: Lapis or ProfileStore sits behind a small adapter, `game-storage.ts`, so the service, purchases and coins behave and are tested the same way with either, and their specs run on player data kept in memory (`MemoryStorage`), without physics or a mock store. Purchases commit through the service in one step and wait for a save that holds them. The purchase IDs that make a receipt count once are saved beside the player's data, in `SavedPlayerData`, and no longer sent to the player's client or handed to the game's services. `PlayerDataService` no longer has a `loaded` signal: implement `OnPlayerLoaded`, or call `whenLoaded` for one player.
