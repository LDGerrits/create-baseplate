---
"create-baseplate": minor
---

- The tools Baseplate's tooling runs (Rojo, Lune, luau-lsp, ree, rur, ror and rbx-merge) now move with create-baseplate instead of on their own: `create-baseplate sync` sets them to the versions the new tooling was built for, the check and `mise run doctor` fail where `mise.toml` pins one at another version, the guard keeps agents from moving one, and the game's Renovate no longer opens updates for them. A project adopted into Baseplate keeps its own pins.
- New `create-baseplate upgrade`: run in a game with `pnpm dlx create-baseplate@latest upgrade`, it syncs the game to that version, then runs `mise install`, `mise run install` and `mise run check`.
