---
title: UI
description: React or Vide components, stories, and checking them as pictures without Studio.
---

In a TypeScript game, UI is React from `@rbxts/react`, or [Vide](#vide) with `--ui vide`. A [Luau game](/luau/) starts with Vide, and takes react-lua from Wally with `--ui react`, written with `React.createElement`. A new game mounts an empty root, `src/app/client/app.tsx` (`App.luau` in a Luau game), where its screens go, and ships its UI primitives with their stories in `src/platform/ui/client/`, so `mise run ui` draws pictures from the start; the `build-ui` skill (`.agents/skills/build-ui/SKILL.md`) covers the rest. Each component worth looking at has a story beside it, `<component>.story.tsx`, in UI Labs' format, so it shows in the UI Labs plugin in Studio too. In a Luau game, stories are `<Component>.story.luau`; the commands below are the same.

- `mise run ui` renders every story to a picture, offline, and prints each picture's path.
- `mise run ui -- --story <path>.story.tsx --actions '<json>'` (`.story.luau` in a Luau game) clicks or types into a story and prints what it printed, to check a component responds.
- `mise run ui -- diff HEAD --story <path>.story.tsx` (`.story.luau` in a Luau game) renders a story before and after your change, with a picture of the difference.
- Add `--viewport 320x240`, or any size, to any of these to render on a smaller or larger screen.

Animation uses `useMotion` from `@rbxts/pretty-react-hooks`, with Ripple; a Luau game with React uses Ripple's own React hooks. To inspect components live in Studio, a TypeScript game can connect React DevTools.

## The design system

A TypeScript game starts with a small design system in `src/platform/ui/client/`, for React and for Vide:

- `theme.ts` holds the game's colours, fonts (Builder Sans), text sizes and corners. Restyling the game is an edit there.
- `Text`, `Panel` and `Button` are built on it, each with its story. A panel is a rounded surface that lays its children out in a column or a row; a button has a primary and a secondary look, grows under the pointer, sinks when pressed and springs back, and plays its click.
- Sizes are in rem: `const rem = useRem()`, then `rem(3)` for three of them. One rem is 16 pixels on a 1080p screen and follows the screen's size (more slowly below 1080p, so text stays readable on a phone), so the same screen fits a phone and a monitor. A story's rem stays 16; render it with `--viewport 844x390` to see it at a phone's size.
- `springs.ts` names the game's springs: `responsive`, `bouncy` and `gentle`.
- In React, `ErrorBoundary` keeps a screen that throws from taking the rest of the UI down, and React's development checks are on in Studio only (`react-flags.ts`).

## Sound

A new game plays its 2D sounds through one module, `src/platform/sound/client/sound.ts` (`Sound.luau` in a Luau game), in three sound groups under `SoundService`: Music, Effects and UI. The module makes them in code when first used, so they're there whether or not the game keeps its world in files, and uses a group of that name the game already has. `playSound(id, group)` (`Sound.play` in Luau) keeps one `Sound` for each id: an effect or a UI sound plays a copy each time, so a quick second play overlaps the first, and music plays one looped track at a time, which `stopSounds("Music")` (`Sound.stop`) ends. `setVolume(group, volume)` and `getVolume(group)` (`Sound.setVolume` and `Sound.volume`) are for a settings screen.

The button plays a click in the UI group when pressed: `rbxasset://sounds/volume_slider.ogg`, which every Roblox client has, until you put your own uploaded sound in `CLICK_SOUND` at the top of the button's file. A button's `clickSound` prop takes another sound, or `false` for none.

## Vide

With `--ui vide`, and in a Luau game by default, the UI is [Vide](https://github.com/centau/vide), from `@rbxts/vide` (in a Luau game, `Packages.Vide` from Wally, built with `Vide.create`), and the rest of this page holds: stories, `mise run ui`, actions and diffs work the same. What differs:

- **Components run once.** A component is a function that returns instances; it never re-renders. State lives in sources, read by calling them (`clicks()`), and a prop given a function updates when the sources it reads change: `` Text={() => `Clicks: ${clicks()}`} ``.
- **State and effects:** `source` makes state, `derive` derives a value, `effect` runs code when sources change, and `cleanup` disposes of what an effect or component set up. Props that change take a function (`clicks: () => number`).
- **Stories** use `CreateVideStory` from `@rbxts/ui-labs` (in a Luau game, from `DevPackages.UILabs`), with `vide: Vide` in its options; a control arrives as a source.
- **Animation:** Vide's `spring`, in place of `useMotion` and Ripple (in a Luau game, `useSpring` and `useMotion` from vide-ripple).
- **Defaults:** Vide sets its own defaults on the instances it creates, such as a white background, unlike Roblox's; set the properties you rely on.
- **Strict mode:** in Studio, set `Vide.strict` where the root is mounted, which reports mistakes with readable errors; live servers skip it.
- **No DevTools or React lint rules** (in a TypeScript game). React's packages and ESLint's react-hooks and react-x rules are gone. With `--state charm`, UI reads signals with `useSignalState` from `@rbxts/vide-charm` (`VideCharm` in a Luau game); Reflex has no Vide binding.
