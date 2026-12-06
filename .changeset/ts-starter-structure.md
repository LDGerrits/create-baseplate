---
"create-baseplate": minor
---

A TypeScript game's client starts in three lines: ignite Flamework, then `mount(<Providers><App /></Providers>)`. `mount` (`ui/mount.tsx`) puts the UI in PlayerGui in strict mode, and `Providers` (`client/providers.tsx`) is the one place a context goes, Reflex's included. Player data has a folder of its own, with its shape, its Lapis check (`isPlayerData`) and `usePlayerData()`, what the UI reads whichever state library holds it; the coins are an example feature in theirs, to follow or delete. The entry scripts start Flamework components only with `--components flamework`, and the starter has no `no-story`, `no-spec` or `trusts-client` comments: a story is asked of a component that draws, and a spec of a service with a public method.
