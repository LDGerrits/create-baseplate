---
"create-baseplate": minor
---

With `--layout rogen`, every folder in `src/` is now a feature with its `server/`, `client/` and `shared/` code inside. The entry scripts, the UI root and the store moved from the side folders into `src/app/`. A Luau game keeps its coins and player data in `coins/` and `playerdata/` folders, as a TypeScript game already did, in either layout.
