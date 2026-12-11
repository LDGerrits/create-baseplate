---
"create-baseplate": minor
---

The coins feature in a starter game is the complete example to copy: in Luau it is a `CoinsService` with a `start` function that `Coins.server.luau` calls, as the `add-feature` skill describes, and in both languages it comes with `tests/e2e/coins.luau`, an end-to-end test that joins a player and waits out a minute of simulated time for the coin. In a Luau game the player data's remotes are `PlayerDataNetwork` (and `StoreNetwork` with Reflex), named as the skill says and as a TypeScript game's are.
