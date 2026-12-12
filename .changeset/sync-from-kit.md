---
"create-baseplate": patch
---

`create-baseplate sync` takes its files from `kit.json`, so a fix to the commit hook, a Luau game's `tsconfig.json` or `rbx-forge.config.ts` reaches an existing game. Workflows stay out of the sync, marked in `kit.json`.

A game that fails to render is no longer left half-written: the CLI builds it beside the folder and moves it in, so running the same command again works.
