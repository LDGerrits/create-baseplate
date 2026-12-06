---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

React from `@rbxts/react`. After starting Flamework, `src/client/runtime.client.tsx` mounts the root, `<App />` inside `<Providers>`. `mount` (`src/ui/client/mount.tsx`) renders it into the player's PlayerGui, in React's strict mode. `Providers` (`src/client/providers.tsx`) holds what every screen reads, the rem and the game's store when it has one: a new context goes there, not in the runtime. `App` (`src/client/app.tsx`) puts each screen in a `Layer` (`src/ui/client/layer.tsx`, a ScreenGui kept across respawns), and each screen places itself:

```tsx
// src/client/app.tsx
import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { type DailyRewardController } from "../daily-reward/client/daily-reward-controller";
import { DailyRewardPanel } from "../daily-reward/client/daily-reward-panel";
import { RoundTimer } from "../round/client/round-timer";
import { Layer } from "../ui/client/layer";

export function App() {
	return (
		<Layer>
			<RoundTimer />
			<DailyRewardPanel controller={Dependency<DailyRewardController>()} />
		</Layer>
	);
}
```

Size in rem, not pixels: `const rem = useRem()` from `src/ui/client/rem.tsx`, then `UDim2.fromOffset(rem(12), rem(3))`. One rem is 16 pixels on a 1080p screen and follows the screen's size, so a screen fits a phone and a monitor; `Scale` parts and 1-pixel strokes stay as they are. Draw with Roblox's own instances:

```tsx
// src/daily-reward/client/streak-bar.tsx
import React from "@rbxts/react";
import { useRem } from "../../ui/client/rem";

export function StreakBar({ days }: { days: number }) {
	const rem = useRem();
	return (
		<frame Size={UDim2.fromOffset(rem(10), rem(0.5))} BackgroundColor3={Color3.fromRGB(60, 60, 60)} BorderSizePixel={0}>
			<frame
				Size={UDim2.fromScale(math.clamp(days / 7, 0, 1), 1)}
				BackgroundColor3={Color3.fromRGB(70, 170, 90)}
				BorderSizePixel={0}
			/>
		</frame>
	);
}
```

A screen takes what it shows as props, so its story can show any state. A component that shows a controller's value takes the controller and subscribes in an effect (React 17 has no `useSyncExternalStore`):

```tsx
// src/daily-reward/client/daily-reward-panel.tsx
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

`exactOptionalPropertyTypes` is on, so a prop that may be passed `undefined` is typed `reward?: Reward | undefined`.

React reads its dev flags once, when it first loads: `src/client/react-config.ts` sets them, and the runtime imports it first; keep it first.

Each component that draws has a story beside it, `<component>.story.tsx`, made with `CreateReactStory` from `@rbxts/ui-labs`. A story renders the component alone, inside a `Frame`, so pass in through props what comes from controllers. A provider, or a `Layer` that holds only a `ScreenGui`, draws nothing there and has none.

`mise run ui` renders every story offline and prints each picture's path. Open each picture you changed and look at it: text cut off, overlap, alignment, the empty state.

- Click or type into a story: `mise run ui -- --story <path>.story.tsx --actions '[{"type":"click","node":"claim","t":0.2}]'` prints what the story printed and the picture's path. A node is named after its React key; a failed action lists the names there are.
- Render a story in another state with its controls: `mise run ui -- --story <path>.story.tsx --controls '{"days":0}'`. `mise run ui -- --help` lists every option.
- See what a change did: `mise run ui -- diff HEAD --story <path>.story.tsx` renders before and after and writes `diff.png`. Do this for every change to how a component looks, and show the user both pictures. `--viewport 844x390` renders on a phone's screen.
- Animate with `useMotion` from `@rbxts/pretty-react-hooks`, which drives a binding, so nothing re-renders.
- A ref (`useRef`) is named `<name>Ref`: React's lint rules know it's a ref only by that name.
- rur needs Roblox Studio's fonts to draw text; outside Windows and WSL, set `RUR_ROBLOX_CONTENT` (see `.env.example`). Without them the pictures have no text: judge layout, size and overlap.
