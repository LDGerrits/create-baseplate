---
"create-baseplate": patch
---

A TypeScript game with player data has `testGame()` (`src/game/testing/server/test-game.ts`) for specs: the game's server systems (player data in memory, purchases, game passes, coins) wired to each other as Flamework wires them, with `join(userId)` for a player whose data has loaded and whom every system has heard. The starter's specs build on it, so a new dependency between systems changes one file rather than every spec, and the coin pickup's spec uses the real coins instead of a stand-in.
