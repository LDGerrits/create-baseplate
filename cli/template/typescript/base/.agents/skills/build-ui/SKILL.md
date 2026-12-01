---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

React from `@rbxts/react`. The UI root is `src/app/client/app.tsx`, a `<screengui>` with `ResetOnSpawn={false}` (or it would vanish each time the character respawns), which `src/app/client/ui-controller.tsx` mounts: `main.client.ts` starts every controller in a `client/` file named `<name>-controller.ts` or `.tsx`. A new screen goes in the root, as a feature's panel does here:

```tsx
// src/app/client/app.tsx
import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { type DailyRewardController } from "../../features/daily-reward/client/daily-reward-controller";
import { DailyRewardPanel } from "../../features/daily-reward/client/daily-reward-panel";

export function App() {
	const dailyReward = Dependency<DailyRewardController>();
	return (
		<screengui ResetOnSpawn={false}>
			<frame
				AnchorPoint={new Vector2(1, 0.5)}
				Position={UDim2.fromScale(1, 0.5)}
				Size={UDim2.fromOffset(220, 60)}
				BackgroundTransparency={1}
			>
				<DailyRewardPanel controller={dailyReward} />
			</frame>
		</screengui>
	);
}
```

The game's UI primitives are in `src/platform/ui/client/`, starting with `button.tsx`: use them, so every screen looks the same, and add a primitive there (with its story) when a second screen needs the same piece. The button plays a click in the UI sound group when pressed: `clickSound` gives one button another sound, or `false` for none, and `CLICK_SOUND` at the top of `button.tsx` is every button's, to replace with the game's own uploaded click. Play other UI sounds with `playSound(id, "UI")` from `src/platform/sound/client/sound.ts`. The controller that mounts the root:

```tsx
// src/app/client/ui-controller.tsx
import { Controller, type OnStart } from "@flamework/core";
import React, { StrictMode } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players } from "@rbxts/services";
import { App } from "./app";

@Controller()
export class UiController implements OnStart {
	onStart() {
		const root = createRoot(new Instance("Folder"));
		root.render(<StrictMode>{createPortal(<App />, Players.LocalPlayer.WaitForChild("PlayerGui"))}</StrictMode>);
	}
}
```

A component that shows a controller's value takes the controller and subscribes to it in an effect (React 17 has no `useSyncExternalStore`), so it never polls; the controller keeps its listeners and calls them when the value changes, and `subscribe` returns the function that unsubscribes:

```tsx
// src/features/daily-reward/client/daily-reward-panel.tsx
import React, { useEffect, useState } from "@rbxts/react";
import { DailyRewardButton } from "./daily-reward-button";
import { type DailyRewardController } from "./daily-reward-controller";

export function DailyRewardPanel({ controller }: { controller: DailyRewardController }) {
	const [reward, setReward] = useState(controller.reward);
	useEffect(() => {
		setReward(controller.reward);
		return controller.subscribe(setReward);
	}, [controller]);
	return (
		<DailyRewardButton
			reward={reward}
			onClaim={() => {
				controller.claim();
			}}
		/>
	);
}
```

A value only one feature uses stays in its controller, as above. A value several features read goes in the game's client state library instead (the State section of `AGENTS.md`, when the game has one), and a component reads it with that library's hook rather than from a controller.

`exactOptionalPropertyTypes` is on, so a prop that may be passed `undefined`, such as a controller's field before it has loaded, is typed `reward?: Reward | undefined`: `reward?: Reward` rejects an explicit `undefined`.

React reads its dev flags once, when it first loads, so set them in `src/app/client/react-flags.ts` (`ReactGlobals.__DEV__ = RunService.IsStudio()`, with `ReactGlobals` from `@rbxts/react-globals`) and import it first in `main.client.ts` (`import "./react-flags";`), before anything that loads React. For React DevTools, see the README. Each component has a story beside it, `<component>.story.tsx`, made with `CreateReactStory` from `@rbxts/ui-labs`. A story renders the component alone, so pass in through props what comes from controllers.

`mise run ui` renders every story offline and prints each picture's path. Open each picture you changed and look at it: text cut off, overlap, alignment, the empty state. A story that renders cleanly can still look wrong.

- To check that a component responds to input, click or type into its story: `mise run ui -- --story <path>.story.tsx --actions '[{"type":"click","node":"buy","t":0.2}]'` prints what the story printed and the picture's path. Actions also take `key`, `text`, `drag` and `wheel`, aimed at a node's name or `x`, `y`. A node is named after its React key (`buy` above), and a failed action lists the names there are.
- To render a story in another state, set its controls: `mise run ui -- --story <path>.story.tsx --controls '{"count":0}'`, rather than editing the story. `mise run ui -- --help` lists every option.
- To see what your change did to a component: `mise run ui -- diff HEAD --story <path>.story.tsx` renders it before and after, and writes `diff.png`. Do this for every change to how a component looks, and show the user both pictures. Add `--viewport 320x240` (any size) to render on a smaller or larger screen.

- Animate with `useMotion` from `@rbxts/pretty-react-hooks`: the motion drives a binding, so nothing re-renders. The same package has hooks for events, timers, debouncing and the previous value.
- A story renders inside a `Frame`, so a component whose root is a `ScreenGui` draws nothing.
- rur needs Roblox Studio's fonts to draw text; outside Windows and WSL, set `RUR_ROBLOX_CONTENT` (see `.env.example`). Without them, as in a cloud session, the pictures have no text: judge layout, size and overlap.
