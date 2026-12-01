---
"create-baseplate": minor
---

The TypeScript data add-ons (ProfileStore and Lapis) now handle developer product purchases and give the client its player's data. `PurchaseService` in `src/game/purchases/server/` is the game's one `ProcessReceipt`: features register each product with a change of the buyer's data, and a purchase is granted once and reported granted only after a save that holds it. The server sends each player a copy of their own data once it loads and after each change, at most once a frame, and `PlayerDataController` keeps it on the client for the UI. `PlayerData` moved to `src/game/player-data/shared/player-data.ts` and gained `purchaseIds`; the Lapis add-on adds it with a migration.
