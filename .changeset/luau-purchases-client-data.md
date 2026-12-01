---
"create-baseplate": minor
---

The Luau data add-ons (ProfileStore and Lapis) now handle developer products and give the client its player's data. `PurchaseService` in `src/game/purchases/server/` is the game's one `ProcessReceipt`: a feature registers a product with a function that changes the player's data, and a receipt is granted once and answered as granted only after a save that holds it. `PlayerData.luau` moves to `src/game/playerdata/shared/`; the server sends each player their own data once it loads and after each change, at most once a frame, and `PlayerDataController` keeps the client's copy, with `get`, a `changed` signal and `whenLoaded`. `PlayerDataService.saveAsync` saves a player's data and waits for the save.
