---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

Vide from `ReplicatedStorage.Packages.Vide`. A component is a function that runs once and returns instances, made with `Vide.create("TextButton")({ ... })`: properties and events by name (`Activated = function() ... end`), children as list entries in the same table. State lives in sources, read by calling them (`clicks()`), and a property given a function updates when the sources it reads change (``Text = function() return `Clicks: {clicks()}` end``). Make state with `Vide.source`, derive values with `Vide.derive`, run code when sources change with `Vide.effect`, and undo what a component set up, such as a subscription, with `Vide.cleanup`. Each component has a story beside it, `<Component>.story.luau`, made with `CreateVideStory` from `ReplicatedStorage.DevPackages.UILabs`. A story renders the component alone and gives it what it shows: its props, and the signals it reads, where it reads Charm's; its controls arrive as sources.

The UI root is `src/client/App.luau`: a `ScreenGui` with `ResetOnSpawn = false` (so it survives a respawn), which `Ui.client.luau` mounts. A new screen goes in it, and places itself. App.luau reaches the client components from `script`, since client code is cloned into each player: `require(script.Parent.ShopPanel)`, or `require(script.Parent.shop.ShopPanel)` for one in an area's folder.

Draw with Roblox's instances, and size in rem, not pixels: `local rem = require(script.Parent.ui.Rem)` from `src/client/`, then `TextSize = function() return rem(1.5) end`. One rem is 16 pixels on a 1080p screen and follows the screen's size, so read it inside a function. When a second screen needs the same piece, make it a component in `src/client/ui/` with its story.

<!-- when: starter=false -->
What a component shows from outside itself comes from a controller; what only that component shows, such as an open panel, stays in its own `Vide.source`.
<!-- end -->
<!-- when: starter=true -->
A component reads what it shows from outside itself from Charm signals, with `useAtom(getter)` from `ReplicatedStorage.Packages.VideCharm` (the State section of `AGENTS.md`); a controller sets them from what the server sends, and keeps no state for the UI. What only that component shows, such as an open panel, stays in its own `Vide.source`. Its story sets the signals it reads before rendering. A component that asks the server for something takes the request as a prop (`onClaim`), and the screen that places it passes the feature's controller's function, so the story needs no controller.
<!-- end -->

A story is a module that returns `CreateVideStory` with its controls and a function that builds the component:

```lua
return UILabs.CreateVideStory({
	vide = Vide,
	controls = { secondsLeft = UILabs.Number(0, 0) },
}, function(props)
	return Counter({
		reward = function()
			return Reward.fromSecondsLeft(props.controls.secondsLeft())
		end,
	})
end)
```

`mise run ui` renders every story offline and prints each picture's path. Open each picture you changed and look at it: text cut off, overlap, alignment, the empty state. A story that renders cleanly can still look wrong.

- To check that a component responds to input, click or type into its story: `mise run ui --story <path>.story.luau --actions '[{"type":"click","node":"TextButton","t":0.2}]'` prints what the story printed and the picture's path. Actions also take `key`, `text`, `drag` and `wheel`, aimed at a node's name or `x`, `y`. A node is named after its `Name`, or its class without one, and a failed action lists the names there are.
- To render a story in another state, set its controls: `mise run ui --story <path>.story.luau --controls '{"count":0}'`, rather than editing the story. `mise run ui -- --help` lists every option. The picture is taken after 1 s; `--time 0.2` catches what has faded by then.
- To see what your change did to a component: `mise run ui diff HEAD --story <path>.story.luau` renders it before and after, and writes `diff.png`. Do this when you change how an existing component looks, and show the user both pictures. Add `--viewport 320x240` (any size) to render on a smaller or larger screen.

- Animate with `Vide.spring`: `Size = Vide.spring(function() return if open() then big else small end, 0.3)` follows a source smoothly.
- Vide sets its own defaults on the instances it creates (a white background, no border, black SourceSans text), unlike Roblox's: set the properties you rely on.
- Vide's property tables aren't type-checked: a misspelled property or a wrong type fails only when the component runs, so render its story.
- A story renders inside a `Frame`, so a component whose root is a `ScreenGui` draws nothing.
- rur needs Roblox Studio's fonts to draw text; outside Windows and WSL, set `RUR_ROBLOX_CONTENT` (see `.env.example`). Without them, as in a cloud session, the pictures have no text: judge layout, size and overlap.
- In Studio, Vide runs in strict mode (set where you mount): it runs each effect twice to catch side effects, and reports mistakes with readable errors.
