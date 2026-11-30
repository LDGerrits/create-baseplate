---
"create-baseplate": patch
---

More fixes from watching agents build in new games:

- `AGENTS.md` asks to be read on its own, since printed with other files it is cut off in the middle, and the TypeScript one points to the docs for hand-written Luau instead of repeating them.
- A shell command that runs `mise run check` is left to the check, and the edit hook says so; a command that runs another task, such as `mise run test`, has the files it wrote checked by the hook as before.
- `mise run ui` with `--controls` or `--actions` and no `--story` is an error, not silently ignored.
- In a TypeScript game, `build-ui` says when a value stays in its controller and when it goes in the state library, and how to type an optional prop under `exactOptionalPropertyTypes`.
- The README's first change and `add-feature` agree that coins go in `game/` and the payout in a feature; a Luau game's Rogen `AGENTS.md` shows how a client module requires another, the Rojo layout's has a `game/` example on each side, and `add-feature` has a typed `leaderstats` example.
