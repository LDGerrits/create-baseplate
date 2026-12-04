---
"create-baseplate": minor
---

The starter game is its wiring and one example of each connection, set up the way Christopher Buss's template and littensy's games are:

- Code sits by where it runs, in `src/server`, `src/client` and `src/shared`, files flat until an area has several of its own, which then gets a folder: `src/ui/client/` with `--layout rogen`, `src/client/ui/` in Rojo's layout. The `layers` rule is gone, and the layout prompt says "by area" for Rogen's. In roblox-ts, `runtime.server.ts` and `runtime.client.tsx` start Flamework, which finds `<name>-service.ts`, `-controller.ts` and `-component.ts` by name, and the client's entry mounts the UI. In Luau, each system is a module and a script that starts it, which Roblox runs.
- The UI is a root of layers (ScreenGuis kept across respawns) sized in rem.
- With player data, the data lives in the state library: a Reflex slice the server's store broadcasts to the clients, or a Charm signal CharmSync sends each player, written to the save by a subscription; without a state library the save holds it and the leaderboard shows it. A player earns a coin a minute, and a coin counter with its story shows them.
- Signals and cleanup come with Sleitnick's Signal and Janitor.
- A multi-place game has a `Places` module that looks place IDs up by name and teleports with retries.
- The world is Studio's Baseplate template, with the current chat.
