---
"create-baseplate": minor
---

A TypeScript game with player data gets `OnPlayerLoaded`: a service that implements `onPlayerLoaded(player, data)` runs it for each player once their data has loaded, players who loaded before it started included, with nothing to connect or replay. `PurchaseService` handles game passes as well as developer products: `registerPass(passId, (player) => ...)` runs for each owner once their data has loaded and for a player who buys the pass in the game, and `ownsPass(player, passId)` answers where it matters. Both come with specs.
