---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

React from `ReplicatedStorage.Packages.React` (react-lua), written with `React.createElement`. Each component has a story beside it, `<Component>.story.luau`, made with `CreateReactStory` from `ReplicatedStorage.DevPackages.UILabs`. A story renders the component alone, so pass in through props what comes from controllers.

The UI root is `src/app/client/App.luau`: a `ScreenGui` with `ResetOnSpawn = false` (so it survives a respawn), which `Start.start()` mounts after the controllers start. A new screen goes in it. App.luau reaches a feature's client components from `script`, since client code is cloned into each player: `require(script.Parent.Parent.features.shop.ShopPanel)`, and a system's as `require(script.Parent.Parent.game.coins.CoinsCounter)` (not a local named `game`, which would hide the global).

The game's UI primitives are in `src/platform/ui/client/`, starting with `Button.luau`: use them, so every screen looks the same, and add a primitive there (with its story) when a second screen needs the same piece. The button plays a click in the UI sound group when pressed: `clickSound` gives one button another sound, or `false` for none, and `CLICK_SOUND` at the top of `Button.luau` is every button's, to replace with the game's own uploaded click. Play other UI sounds with `Sound.play(id, "UI")` from `src/platform/sound/client/Sound.luau`.

A value only one feature uses stays in its controller. A value several features read goes in the game's client state library instead (the State section of `AGENTS.md`, when the game has one), and a component reads it with that library's hook rather than from a controller.

A story is a module that returns `CreateReactStory` with its controls and a function that renders the component:

```lua
return UILabs.CreateReactStory({
	react = React,
	reactRoblox = ReactRoblox,
	controls = { count = UILabs.Number(0, 0) },
}, function(props)
	return React.createElement(Counter, { count = props.controls.count })
end)
```

`mise run ui` renders every story offline and prints each picture's path. Open each picture you changed and look at it: text cut off, overlap, alignment, the empty state. A story that renders cleanly can still look wrong.

- To check that a component responds to input, click or type into its story: `mise run ui -- --story <path>.story.luau --actions '[{"type":"click","node":"buy","t":0.2}]'` prints what the story printed and the picture's path. Actions also take `key`, `text`, `drag` and `wheel`, aimed at a node's name or `x`, `y`. A node is named after its React key (`buy` above), and a failed action lists the names there are.
- To render a story in another state, set its controls: `mise run ui -- --story <path>.story.luau --controls '{"count":0}'`, rather than editing the story. `mise run ui -- --help` lists every option.
- To see what your change did to a component: `mise run ui -- diff HEAD --story <path>.story.luau` renders it before and after, and writes `diff.png`. Do this for every change to how a component looks, and show the user both pictures. Add `--viewport 320x240` (any size) to render on a smaller or larger screen.

- Animate with `useSpring` or `useMotion` from `ReplicatedStorage.Packages.ReactRipple`: the animation drives a binding, so nothing re-renders.
- A story renders inside a `Frame`, so a component whose root is a `ScreenGui` draws nothing.
- rur needs Roblox Studio's fonts to draw text; outside Windows and WSL, set `RUR_ROBLOX_CONTENT` (see `.env.example`). Without them, as in a cloud session, the pictures have no text: judge layout, size and overlap.
