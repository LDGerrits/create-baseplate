## Player data

`PlayerDataService` (`src/game/player-data/server/`) loads each player's saved data with Lapis (`@rbxts/lapis`) when they join, and saves it when they leave. Other services read it with `get(userId)` and change it with `update(userId, (data) => newData)`, getting the service through their constructor. A client's request can come before the player's data has loaded, so a service that sends a player their saved value calls `whenLoaded(player, (player, data) => ...)`, which runs now when it has loaded and once it does when not; a service that sets something up for every player once their data has loaded (a leaderstat, a perk, a starting tool) implements `OnPlayerLoaded` from `player-data-service.ts` instead, `onPlayerLoaded(player, data)`, which Flamework finds and which runs for each player who loads, those who loaded before it started included, so there is nothing to connect or replay. To save a new field, add it to `PlayerData` and `DEFAULT_PLAYER_DATA` in `src/game/player-data/shared/player-data.ts` (where the client can type it too), to `validate` in `game-storage.ts`, and to a Lapis migration that adds it to data saved before, after the others in `migrations`; Lapis rejects data `validate` doesn't accept, and the player can't load. Studio saves to a mock store, forgotten when the server stops. To test a migration, or a field added since, against data an earlier version saved, seed a mock store with `seedPlayerData(store, "Test_Earlier", 7, { coins: 5 })` (`seed-player-data.ts`), then open it with `gameStorage("Test_Earlier")`, as `game-storage.spec.ts` does. Lapis moves only while physics runs, which an Open Cloud execution session (`mise run test:engine` in CI) doesn't do, so specs of the storage go in a `whileSimulating` block (a `describe` that skips there). A spec doesn't call `jest.resetModules()` across the data module: Lapis keeps its config (the mock DataStore) in its module and starts an autosave and a `BindToClose` when it loads, so a reload loses the one and starts another of the other. A spec gives the service player data in memory, `PlayerDataService.withStorage(new MemoryStorage())` (`memory-storage.ts`, which can also make loads or saves fail, or another server take a player's data over), and loads a player with `load(userId)`; it needs no physics or mock store, as `player-data-service.spec.ts` and the purchase and coins specs show. The service reaches Lapis only through `game-storage.ts`, an adapter of `PlayerDataStorage` (`player-data-storage.ts`) with its own spec.

The client has a copy of its own player's data, and no other player's: the service sends it once it has loaded and after each `update` that changes it, at most once a frame, and `PlayerDataController` (`src/game/player-data/client/`) keeps it: `get()` (undefined until the first copy arrives), the `changed` signal, and `whenLoaded((data) => ...)`. The client never sends player data back: a change the player asks for is a request to a feature's service, which calls `update`.
A component reads it with `usePlayerData()` (`src/game/player-data/client/use-player-data.ts`), a source of the latest copy, undefined until the first arrives: `const data = usePlayerData()`, then `() => data()?.coins` in a prop, as the coins HUD does.
With Reflex the hook reads the store's `playerData` slice, so a selector of the store sees the same copy (the State section). <!-- when: state=reflex -->
With Charm the hook reads the `playerData` signal, so a `computed` of it sees the same copy (the State section). <!-- when: state=charm -->

`PurchaseService` (`src/game/purchases/server/`) is the game's one `ProcessReceipt`: never set `MarketplaceService.ProcessReceipt` anywhere else, since a second one replaces it. A feature registers each of its developer products once, with a change of the buyer's data as `update` takes, getting the service through its constructor:

```ts
onStart() {
	this.purchases.register(packProductId, (data) => ({ ...data, coins: data.coins + packCoins }));
}
```

It grants a purchase once, and tells Roblox it is granted only after a save that holds it has completed; until then Roblox offers the receipt again, in this server or the player's next. It keeps the latest 50 purchase IDs beside the player's data, in `SavedPlayerData` (`saved-player-data.ts`), the server's part of what is saved, which the player's client never gets; a grant changes `PlayerData` only. A purchase whose player's data isn't loaded, whose product has nothing registered (with a warning), whose grant throws or whose save fails changes nothing and waits for Roblox to offer it again. Its spec drives `processReceipt` with a receipt made in the spec, as a feature's spec of its products can.

`GamePassService`, beside it, holds the game passes. A feature registers what a pass does for a player who owns it, run once their data has loaded (Roblox is asked then) and as soon as one buys it in the game, and asks `owns(player, passId)` where it matters, such as before doubling a reward:

```ts
onStart() {
	this.gamePasses.register(SPEED_PASS_ID, (player) => {
		player.SetAttribute("FastRunner", true);
	});
}
```

Owning the pass is the record: keep what it gives out of saved data, so it is given again in each server, and a pass bought on the website counts at the next join. To prompt a purchase, the client calls `MarketplaceService.PromptGamePassPurchase(player, passId)`; the server hears the result itself, so no remote is needed. A spec checks ownership with `GamePassService.withPassCheck((userId, passId) => ...)` instead of asking Roblox.

## Coins

The game starts with coins, which show how the pieces above fit together: a player earns them in play, buys more, and sees them on screen.

- `CoinsService` (`src/game/coins/server/`) owns them: `earn(player, amount)` adds coins a player earned in play to their saved data, doubled when they own the VIP pass, and false when their data isn't loaded. It registers the coin pack with `PurchaseService` and VIP with `GamePassService`, as the snippets above show.
- `COIN_SHOP` (`src/game/coins/shared/coins.ts`) lists what is for sale: the pack's developer product, how many coins it gives, and the VIP game pass. Nothing is on sale until the user puts in IDs from the Creator Dashboard; ask them for those rather than inventing one.
- `CoinPickupService` (`src/features/coin-pickup/server/`) gives `PICKUP_COINS` to a player who touches a part tagged `CoinPickup`, and hides the part until it respawns: one service over `CollectionService` with a `Janitor` per part, the pattern for behaviour on tagged parts. Its spec covers the rules; touching runs only in real Roblox, in `coin-pickup-touch.engine.spec.ts`. <!-- when: managed=full -->
- `CoinPickupService` (`src/features/coin-pickup/server/`) gives `PICKUP_COINS` to a player who touches a part tagged `CoinPickup`, and hides the part until it respawns: one service over `CollectionService` with a `Janitor` per part, the pattern for behaviour on tagged parts. Tag parts `CoinPickup` in the user's Studio place. Its spec covers the rules; touching runs only in real Roblox, in `coin-pickup-touch.engine.spec.ts`. <!-- when: managed=partial -->
- The HUD shows the coins and, when the pack is on sale, a button that opens Roblox's purchase prompt; the server grants it. `CoinsHud` (`src/game/coins/client/coins-hud.tsx`) takes what it shows as props, so its story shows every state, and `CoinsScreen` (`coins-screen.tsx`, mounted in `app.tsx`) gives it the player's coins.

To earn coins another way, call `earn` from the new feature; delete `src/features/coin-pickup` when the game no longer needs it. Spending coins on something in the game is a method of `CoinsService` beside `earn`.
