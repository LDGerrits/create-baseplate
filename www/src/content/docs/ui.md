---
title: UI
description: Components, their stories, and checking them as pictures without Studio.
---

UI is React in a TypeScript game and [Vide](https://github.com/centau/vide) in a Luau game. The UI root is `src/client/app.tsx` (`App.luau` in Luau), where your screens go.

Each component worth looking at has a story next to it, `<component>.story.tsx` or `<Component>.story.luau`. Stories use UI Labs' format, so they also show in the UI Labs plugin in Studio.

## Checking UI without Studio

```sh
mise run ui                                               # render every story to a picture
mise run ui --story <path> --viewport 844x390             # one story, on a phone-sized screen
mise run ui --story <path> --actions '<json>'             # click or type into it
mise run ui diff HEAD --story <path>                      # before and after your change
```

Your agent looks at these pictures to check what it built, on any screen size, without opening Studio. The check runs every story too, without a picture.

`diff` takes any git ref in place of `HEAD`, and compiles a TypeScript game as it was there. Both pictures use the packages installed now, so it doesn't show what a package update changed. A story the ref doesn't have yet has no before, and `diff` says so.

To see what a component costs, add `--profile work,alloc`: it writes where the script time went, from mounting the story to its picture.

## Sizes

Sizes are in rem: `rem(3)` is three of them. One rem is 16 pixels on a 1080p screen and scales with the screen, so the same screen fits a phone and a monitor.

## In Vide

Vide works differently from React:

- A component runs once and never re-renders. State lives in sources, which you read by calling them: `clicks()`.
- A property given a function updates when the sources it reads change.
- Vide sets its own defaults, such as a white background, so set the properties you rely on.
