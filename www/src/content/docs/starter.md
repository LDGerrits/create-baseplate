---
title: The starter game
description: What a starter game comes with, where its code goes, and the two choices that change its shape.
---

A starter game is a small working game: players earn a coin a minute, saved between sessions, shown in the corner of the screen. It comes with one set of libraries, wired in and tested, so nothing needs deciding before your first feature.

| | Luau | TypeScript |
| --- | --- | --- |
| UI | [Vide](https://github.com/centau/vide) | [React](https://react.dev) for Roblox |
| Client state | [Charm](https://github.com/littensy/charm) | [Reflex](https://github.com/littensy/reflex) |
| Player data | [ProfileStore](https://github.com/MadStudioRoblox/ProfileStore) | [Lapis](https://github.com/nezuo/lapis) |
| Networking | [Remo](https://github.com/littensy/remo) | Flamework networking |

The game's `AGENTS.md` explains each one to your agent. To use another library, change your code; nothing stops you.

## Where code goes

```
src/server/    runs on the server
src/client/    runs on each player's device
src/shared/    both
tests/e2e/     end-to-end tests
world/         the map and lighting
```

A feature is a folder in each side that has code for it: `src/server/shop/` and `src/client/shop/`. The coins feature is laid out that way: a service that pays on a timer, a rule with its tests, a UI component with its story, and an end-to-end test. Copy it for your first feature, or delete it.

The check keeps each side's code on its side, so client code can't reach server-only services, and shared code can't import either side.

## Several places

With several places (`--places multi`), each place is a folder in `projects/`, such as `projects/lobby/` and `projects/game/`, with its own scripts, map and tests. Code they share lives in `projects/common/`. The check builds and tests every place; Studio commands name one: `mise run dev lobby`. A helper sends players to another place by its name.

## Where the map lives

By default the map and lighting are files in `world/`, next to the code. Studio edits them and saves them back, so an agent can build and test the real place, and git tracks every change. Team Create can't edit such a place.

With `--managed partial`, Studio keeps the place and its map, and the files hold only the code. Use it if your team builds together in Team Create. You then publish from Studio. See [World and Studio](/world-and-studio/).
