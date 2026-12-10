## State

State the UI shows lives in Charm signals, from `ReplicatedStorage.Packages.Charm`: `Charm.signal(0)` returns a getter and a setter, kept in the module of the system that owns them. That is anything a component shows that comes from outside it: controllers set the signals from what the server sends, and keep no state for the UI themselves; what only one component shows stays in that component. Derive values with `Charm.computed`, and react to changes outside UI with `Charm.effect` or `Charm.subscribe`. UI reads a signal with `useAtom(getter)` from `ReplicatedStorage.Packages.VideCharm`, which gives a Vide source that follows it. Charm's API is its README, `Packages/_Index/littensy_charm@*/charm/README.md`.

The server sends a client its signals with CharmSync (`ReplicatedStorage.Packages.CharmSync`): `CharmSync.server.addSignalsToClient(player, { name = getter })` on the server and `CharmSync.client.addSignals({ name = setter })` on the client, as the player's data does. <!-- when: data=lapis|profilestore -->

A spec can't require a module that loads Charm: Jest refuses the string requires inside it. Keep a rule in a module of its own, as `src/server/coins/Payout.luau` does, and test that; test what the signals do end to end. <!-- when: data=lapis|profilestore -->

A spec can't require a module that loads Charm: Jest refuses the string requires inside it. Keep a rule in a module of its own and test that; test what the signals do end to end. <!-- when: data=none -->
