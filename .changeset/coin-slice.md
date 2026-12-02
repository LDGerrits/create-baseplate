---
"create-baseplate": minor
---

A TypeScript game with player data starts with coins instead of a spinner, so its pieces work together: `CoinsService` adds what a player earns in play to their saved data, doubled with a VIP game pass, and sells a coin pack as a developer product; `CoinPickupService` gives coins for touching a part tagged `CoinPickup`; and a HUD built from the UI primitives shows them, with a button that opens the purchase prompt once the pack's ID is set in `src/game/coins/shared/coins.ts`. Components read player data with one hook, `usePlayerData()`, which reads Reflex's store or Charm's signal when the game has one. The components add-ons no longer bring the spinner: they add their package and their section of `AGENTS.md`.
