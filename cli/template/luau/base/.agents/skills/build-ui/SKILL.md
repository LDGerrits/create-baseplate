---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

The UI is Vide, from `ReplicatedStorage.Packages.Vide`: https://centau.github.io/vide/, and its source in `Packages/_Index/centau_vide@*/vide/src/`. `Ui.client.luau` mounts the root, `src/client/App.luau`.

## Stories

A story, `<Component>.story.luau` beside its component, renders it alone with `CreateVideStory` from `ReplicatedStorage.DevPackages.UILabs`, and gives it what it shows through its controls, which arrive as sources. Copy one that's there. Give a component each state it shows (open, empty, a count) as a prop, so a story's controls reach it.

## Look at it

`mise run ui` renders every story offline and prints each picture's path; `mise run ui --filter <name>` renders the ones whose path matches. Open each picture you changed: text cut off, overlap, alignment, the empty state. A story that renders cleanly can still look wrong.

- **Another state:** `mise run ui --story <path>.story.luau --controls '{"amount":0}'` sets its controls, rather than editing the story.
- **Clicks and keys:** `mise run ui --story <path>.story.luau --actions '[{"type":"click","node":"TextButton","t":0.2}]'` prints what the story printed and the picture's path. Actions also take `key`, `text`, `drag` and `wheel`, aimed at a node's name or `x`, `y`. A node is named after its `Name`, or its class without one, and a failed action lists the names there are.
- **Before and after:** `mise run ui diff HEAD --story <path>.story.luau` renders it at both and writes `diff.png`. Both use the packages installed now. Show the user both pictures when you change how an existing component looks.
- **Screen size:** `--viewport 844x390`, any size (that one is a phone's). The picture is taken after 1 s; `--time 0.2` catches what has faded by then. `mise run ui --help` lists every option.
- **On a phone, in the game:** the real screen with its touch buttons and notch, in Studio: `.agents/skills/drive-studio/phones.md`.
- **Fonts:** r-interface takes Roblox's fonts from the Roblox Studio on this machine; without one, see `.env.example` for the variable to set. Without them, as in a cloud session, the pictures have no text: judge layout, size and overlap.

## Vide's surprises

- Vide sets its own defaults on the instances it creates (a white background, no border, black SourceSans text), unlike Roblox's: set the properties you rely on.
- Vide's property tables aren't type-checked: a misspelled property or a wrong type fails only when the component runs, so render each of its states through the story's controls; one no story reaches passes the check.
- In Studio, Vide runs in strict mode (set where you mount): it runs each effect twice to catch side effects.
