---
"create-baseplate": minor
---

With player data and a state library, a TypeScript game starts with the player's own copy of their data in that library: Reflex games start with the store, a `playerData` slice with `selectPlayerData` and `selectCoins`, and the UI root inside a `ReflexProvider`; Charm games start with a `playerData` signal for `useSignalState`. Each comes with a spec, and `AGENTS.md` says to read player data from there rather than subscribe to the controller.
