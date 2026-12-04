---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

Vide from `@rbxts/vide`. Components are functions that run once and return instances. State lives in sources, read by calling them (`clicks()`), and a prop given a function updates when the sources it reads change (`` Text={() => `Clicks: ${clicks()}`} ``). Make state with `source`, derive values with `derive`, run code when sources change with `effect`, and dispose of subscriptions with `cleanup`.

The runtime mounts the root, `App` in `src/app/client/app.tsx`, into the player's PlayerGui:

```tsx
// src/app/client/runtime.client.tsx
import { Flamework } from "@flamework/core";
import { Players, RunService } from "@rbxts/services";
import Vide, { mount } from "@rbxts/vide";
import { App } from "./app";

Flamework.addPathsGlob("src/**/client/*-controller.ts");
Flamework.addPathsGlob("src/**/client/*-component.ts");
Flamework.ignite();

Vide.strict = RunService.IsStudio();
mount(() => <App />, Players.LocalPlayer.WaitForChild("PlayerGui"));
```

`App` puts each screen in a `Layer` (`src/platform/ui/client/layer.tsx`, a ScreenGui kept across respawns), and each screen places itself. Draw with Roblox's instances, and size in rem, not pixels: `const rem = useRem()` from `src/platform/ui/client/rem.ts`, read in a function prop so it follows the screen: `Size={() => UDim2.fromOffset(rem(12), rem(3))}`. One rem is 16 pixels on a 1080p screen. When a second screen needs the same piece, make it a component in `src/platform/ui/client/` with its story.

Each component has a story beside it, `<component>.story.tsx`, made with `CreateVideStory` from `@rbxts/ui-labs`. A story renders the component alone, inside a `Frame`, so pass in through props what comes from controllers; a root that is a `ScreenGui` draws nothing there.

`mise run ui` renders every story offline and prints each picture's path. Open each picture you changed and look at it: text cut off, overlap, alignment, the empty state.

- Click or type into a story: `mise run ui -- --story <path>.story.tsx --actions '[{"type":"click","node":"TextButton","t":0.2}]'`. A node is named after its `Name`, or its class without one; a failed action lists the names there are.
- Render a story in another state with its controls: `mise run ui -- --story <path>.story.tsx --controls '{"amount":0}'`. `mise run ui -- --help` lists every option.
- See what a change did: `mise run ui -- diff HEAD --story <path>.story.tsx` renders before and after and writes `diff.png`. Do this for every change to how a component looks, and show the user both pictures. `--viewport 844x390` renders on a phone's screen.
- Animate with Vide's `spring`: `const [shown] = spring(() => (open() ? 1 : 0), 0.3, 0.8)` returns the moving value first.
- Vide sets its own defaults on the instances it creates (such as a white background), unlike Roblox's: set the properties you rely on.
- rur needs Roblox Studio's fonts to draw text; outside Windows and WSL, set `RUR_ROBLOX_CONTENT` (see `.env.example`).
