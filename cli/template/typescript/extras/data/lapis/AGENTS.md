## Player data

`PlayerDataService` (`src/game/player-data/server/`) loads each player's saved data with Lapis (`@rbxts/lapis`) when they join, and saves it when they leave. Other services read it with `get(userId)` and change it with `update(userId, (data) => newData)`, getting the service through their constructor. A client's request can come before the player's data has loaded, so a service that sends a player their saved value calls `whenLoaded(player, (player, data) => ...)`, which runs now when it has loaded and once it does when not; a service that sets something up for every player once their data has loaded (a leaderstat, a perk, a starting tool) implements `OnPlayerLoaded` from `player-data-service.ts` instead, `onPlayerLoaded(player, data)`, which Flamework finds and which runs for each player who loads, those who loaded before it started included, so there is nothing to connect or replay. To save a new field, add it to `PlayerData` and `DEFAULT_PLAYER_DATA` in `src/game/player-data/shared/player-data.ts` (where the client can type it too), to `validate` in the service, and to a Lapis migration that adds it to data saved before, after the others in `migrations` in `createCollection`'s options; Lapis rejects data `validate` doesn't accept, and the player can't load. Studio saves to a mock store, forgotten when the server stops, and specs give the service their own (`player-data-service.spec.ts`). To test a migration, or a field added since, against data an earlier version saved, seed the store with `seedPlayerData(store, "Test_Earlier", 7, { coins: 5 })` (`seed-player-data.ts`), then load it with `PlayerDataService.withCollection("Test_Earlier")`. Lapis moves only while physics runs, which an Open Cloud execution session (`mise run test:engine` in CI) doesn't do, so specs that load data go in a `whileSimulating` block (a `describe` that skips there), as that spec's do. A spec of a service that uses player data doesn't call `jest.resetModules()` across the data module: Lapis keeps its config (the mock DataStore) in its module and starts an autosave and a `BindToClose` when it loads, so a reload loses the one and starts another of the other.

The client has a copy of its own player's data, and no other player's: the service sends it once it has loaded and after each `update` that changes it, at most once a frame, and `PlayerDataController` (`src/game/player-data/client/`) keeps it: `get()` (undefined until the first copy arrives), the `changed` signal, and `whenLoaded((data) => ...)`. The client never sends player data back: a change the player asks for is a request to a feature's service, which calls `update`.
A component reads it as the build-ui skill reads a controller's value: it takes the controller, starts its state from `get()`, and in a `useEffect` connects `changed` to the state setter and returns a function that disconnects it. <!-- when: state=none -->
A component reads it from the Reflex store, which holds the same copy (the State section): `useSelector(selectPlayerData)`, or a selector of the one field it shows, such as `selectCoins`. <!-- when: state=reflex -->
A component reads it from the `playerData` signal, which holds the same copy (the State section): `useSignalState(playerData)`. <!-- when: state=charm -->

`PurchaseService` (`src/game/purchases/server/`) is the game's one `ProcessReceipt`: never set `MarketplaceService.ProcessReceipt` anywhere else, since a second one replaces it. A feature registers each of its developer products once, with a change of the buyer's data as `update` takes, getting the service through its constructor:

```ts
onStart() {
	this.purchases.register(COINS_PACK_ID, (data) => ({ ...data, coins: data.coins + 100 }));
}
```

It grants a purchase once, keeping the latest 50 purchase IDs in the data's `purchaseIds`, and tells Roblox it is granted only after a save that holds it has completed (`save(userId)`); until then Roblox offers the receipt again, in this server or the player's next. A purchase whose player's data isn't loaded, whose product has nothing registered (with a warning) or whose grant throws changes nothing and waits for Roblox to offer it again. Its spec drives `processReceipt` with a receipt made in the spec, as a feature's spec of its products can.

`GamePassService`, beside it, holds the game passes. A feature registers what a pass does for a player who owns it, run once their data has loaded (Roblox is asked then) and as soon as one buys it in the game, and asks `owns(player, passId)` where it matters, such as before doubling a reward:

```ts
onStart() {
	this.gamePasses.register(VIP_PASS_ID, (player) => {
		player.SetAttribute("Vip", true);
	});
}
```

Owning the pass is the record: keep what it gives out of saved data, so it is given again in each server, and a pass bought on the website counts at the next join. To prompt a purchase, the client calls `MarketplaceService.PromptGamePassPurchase(player, passId)`; the server hears the result itself, so no remote is needed. A spec checks ownership with `GamePassService.withPassCheck((userId, passId) => ...)` instead of asking Roblox.
