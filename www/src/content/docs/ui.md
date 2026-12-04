---
title: UI
description: React or Vide components, stories, and checking them as pictures without Studio.
---

In a TypeScript game, UI is React from `@rbxts/react`, or [Vide](#vide) with `--ui vide`. A [Luau game](/luau/) starts with Vide, and takes react-lua from Wally with `--ui react`, written with `React.createElement`. The client's entry mounts the root, `src/app/client/app.tsx` (`App.luau` in a Luau game), where the screens go; with player data, it holds a coin counter, the one component the game starts with. The `build-ui` skill (`.agents/skills/build-ui/SKILL.md`) covers the rest. Each component worth looking at has a story beside it, `<component>.story.tsx`, in UI Labs' format, so it shows in the UI Labs plugin in Studio too. In a Luau game, stories are `<Component>.story.luau`; the commands below are the same.

- `mise run ui` renders every story to a picture, offline, and prints each picture's path.
- `mise run ui -- --story <path>.story.tsx --actions '<json>'` (`.story.luau` in a Luau game) clicks or types into a story and prints what it printed, to check a component responds.
- `mise run ui -- diff HEAD --story <path>.story.tsx` (`.story.luau` in a Luau game) renders a story before and after your change, with a picture of the difference.
- Add `--viewport 320x240`, or any size, to any of these to render on a smaller or larger screen.

## Layout and size

Each screen sits in the root's ScreenGui (a `Layer` in TypeScript, kept across respawns) and places itself. Sizes are in rem, from `src/platform/ui/client/rem.tsx` (`Rem.luau` in a Luau game): `const rem = useRem()`, then `rem(3)` for three of them. One rem is 16 pixels on a 1080p screen and follows the screen's size (more slowly below 1080p, so text stays readable on a phone), so the same screen fits a phone and a monitor. A story's rem stays 16; render it with `--viewport 844x390` to see it at a phone's size. In React, the game's development checks are on in Studio only (`react-config.ts`, which the client's entry imports first).

## Vide

With `--ui vide`, and in a Luau game by default, the UI is [Vide](https://github.com/centau/vide), from `@rbxts/vide` (in a Luau game, `Packages.Vide` from Wally, built with `Vide.create`), and the rest of this page holds: stories, `mise run ui`, actions and diffs work the same. What differs:

- **Components run once.** A component is a function that returns instances; it never re-renders. State lives in sources, read by calling them (`clicks()`), and a prop given a function updates when the sources it reads change: `` Text={() => `Clicks: ${clicks()}`} ``.
- **State and effects:** `source` makes state, `derive` derives a value, `effect` runs code when sources change, and `cleanup` disposes of what an effect or component set up. Props that change take a function (`amount: () => number`).
- **Stories** use `CreateVideStory` from `@rbxts/ui-labs` (in a Luau game, from `DevPackages.UILabs`), with `vide: Vide` in its options; a control arrives as a source.
- **Animation:** Vide's `spring`.
- **Defaults:** Vide sets its own defaults on the instances it creates, such as a white background, unlike Roblox's; set the properties you rely on.
- **Strict mode:** in Studio, `Vide.strict` is on where the root is mounted, which reports mistakes with readable errors; live servers skip it.
- **No React lint rules** (in a TypeScript game). React's packages and ESLint's react-hooks and react-x rules are gone. With `--state charm`, UI reads signals with `useAtom` from `@rbxts/vide-charm` (`VideCharm` in a Luau game); Reflex has no Vide binding.
