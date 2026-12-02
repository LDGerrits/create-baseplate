## State

Client state lives in Charm signals (`@rbxts/charm`). A controller owns its signals and exposes the getter; UI reads one with `useSignalState(getter)` from `@rbxts/react-charm`, and re-renders when it changes. Derive values with `computed`, and react to changes outside UI with `effect` or `subscribe`. Charm's full API is its README, `node_modules/@rbxts/charm/README.md`. <!-- when: ui=react -->
Client state lives in Charm signals (`@rbxts/charm`). A controller owns its signals and exposes the getter; UI reads one with `useSignalState(getter)` from `@rbxts/vide-charm`, which gives a Vide source that follows the signal. Derive values with `computed`, and react to changes outside UI with `effect` or `subscribe`. Charm's full API is its README, `node_modules/@rbxts/charm/README.md`. <!-- when: ui=vide -->

The player's own saved data is a signal from the start: `playerData`, in `src/game/player-data/client/player-data-signal-controller.ts`, which that controller sets to each copy the server sends (undefined until the first arrives). Components read it through `usePlayerData()` (the Player data section), which reads that signal. <!-- when: data=lapis|profilestore -->
