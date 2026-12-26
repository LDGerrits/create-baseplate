---
name: save-and-sync
description: How this game saves what players have, keeps state in signals, and lets client and server talk. Use when adding or changing anything that's saved, a signal, a remote, a service, or what players see of each other.
---

# Save and sync

What a player has goes one way round: a client asks through a remote, the server checks it and changes the player's data in a signal, and that signal is both saved and sent to the client.

`src/server/coins/CoinsService.luau`, started by `Coins.server.luau`, gives every player a coin a minute, and is the example to follow or delete. `Coins` (`src/client/coins/Coins.luau`) shows them, and `tests/e2e/coins.luau` is its end-to-end test.

## The save

`src/server/playerdata/PlayerData.server.luau` loads each player's data with ProfileStore (`ServerScriptService.ServerPackages.ProfileStore`) when they join, and ends the session when they leave. A player whose data doesn't load, or whose session another server takes, is kicked to rejoin. Studio saves to a mock store, forgotten when the server stops.

- **To save something new**, add it to the `PlayerData` type and `DEFAULT` in `src/shared/playerdata/PlayerData.luau`. `Reconcile` gives it to data saved before.
- **`Reconcile` only adds what's missing.** A field that gets another type or meaning keeps its old value in old saves: give it a new name instead.
- **A change is a changed copy**: `PlayerDataState.update(player.Name, function(data) ... end)` (`src/server/playerdata/PlayerDataState.luau`). `table.clone` copies one level, so also copy each nested table you change.

A subscription writes each change to the save, and CharmSync sends each player their own copy, which the client keeps in its own `PlayerDataState` (`src/client/playerdata/PlayerDataState.luau`). UI reads it with `useAtom(PlayerDataState.get)`, as `App` does.

## Signals

State the UI shows lives in Charm signals, from `ReplicatedStorage.Packages.Charm`: `Charm.signal(0)` returns a getter and a setter.

- **Derive** a value with `Charm.computed`, and react to a change outside UI with `Charm.effect` or `Charm.subscribe`.
- **UI reads a signal** with `useAtom(getter)` from `ReplicatedStorage.Packages.VideCharm`, which gives a Vide source that follows it.
- **The server sends a client its signals** with CharmSync (`ReplicatedStorage.Packages.CharmSync`): `CharmSync.server.addSignalsToClient(player, { name = getter })` on the server and `CharmSync.client.addSignals({ name = setter })` on the client.
- **CharmSync keeps one state per name for the whole server.** What differs per player needs a name per player, as `PlayerData.syncKey(player)` gives, or one player gets another's.
- **A spec can't require a module that loads Charm**: Jest refuses the string requires inside it. Keep a rule in a module of its own, as `src/server/coins/Payout.luau` does, and test that; test what the signals do end to end.

Charm's API is its README, `Packages/_Index/littensy_charm@*/charm/README.md`.

## Remotes

The server takes what clients send only through [Remo](https://github.com/littensy/remo), which has no README in its package: its API and types are in `Packages/_Index/littensy_remo@*/remo/src/types.luau`.

- **Each remote the server takes has validators and a throttle**, and the check fails without: `buy = Remo.remote(t.string).middleware(Remo.throttleMiddleware(1))`. Validators drop calls with the wrong arguments, and the throttle drops floods.
- **The server checks everything else**: that the player has it, can pay for it, and isn't too early.
