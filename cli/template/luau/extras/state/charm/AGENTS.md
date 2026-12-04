## State

State that several systems or screens read lives in Charm signals, from `ReplicatedStorage.Packages.Charm`: `Charm.signal(0)` returns a getter and a setter, kept in the module of the system that owns them. Derive values with `Charm.computed`, and react to changes outside UI with `Charm.effect` or `Charm.subscribe`. UI reads a signal with `useAtom(getter)` from `ReplicatedStorage.Packages.VideCharm`, which gives a Vide source that follows it. Charm's API is its README, `Packages/_Index/littensy_charm@*/charm/README.md`.

The server sends a client its signals with CharmSync (`ReplicatedStorage.Packages.CharmSync`): `CharmSync.server.addSignalsToClient(player, { name = getter })` on the server and `CharmSync.client.addSignals({ name = setter })` on the client, as the player's data does. <!-- when: data=lapis|profilestore -->
