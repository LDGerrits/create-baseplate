---
"create-baseplate": patch
---

A spec can start from data an earlier version saved: the Lapis and ProfileStore add-ons, in both languages, come with a seed helper for their mock store (`seedPlayerData` in TypeScript, `PlayerDataService.seed` in Luau) and a spec that loads seeded data, so a migration or a new field is tested without a cast or a `$tuple`. `write-tests` and the Player data section of `AGENTS.md` show it.
