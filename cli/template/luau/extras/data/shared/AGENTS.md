## Player data

`src/server/playerdata/PlayerData.server.luau` loads each player's saved data with ProfileStore (`ServerScriptService.ServerPackages.ProfileStore`) when they join and ends the session when they leave; a player whose data doesn't load, or whose session another server takes, is kicked to rejoin. Add a saved field to the `PlayerData` type and `DEFAULT` in `src/shared/playerdata/PlayerData.luau`; `Reconcile` gives it to data saved before.
Studio saves to a mock store, forgotten when the server stops. A change is a changed copy: `table.clone` copies one level, so also copy each nested table you change.

The server keeps it in a signal (`src/server/playerdata/PlayerDataState.luau`) and changes it with `PlayerDataState.update(player.Name, function(data) ... end)`; a subscription writes each change to the save, and CharmSync sends each player their own copy, which the client keeps in its own `PlayerDataState` (`src/client/`). UI reads it with `useAtom(PlayerDataState.get)`, as `App` does.

`src/server/coins/CoinsService.luau`, started by `Coins.server.luau`, gives every player a coin a minute: the game's one change to saved data, for the next to follow, with `tests/e2e/coins.luau` as the end-to-end test to copy. `Coins` (`src/client/coins/Coins.luau`) shows them, taking the amount as a prop so its story can show any.
