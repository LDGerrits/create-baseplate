---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

React from `@rbxts/react`. The UI root is `src/app/client/app.tsx`, a `<screengui>` with `ResetOnSpawn={false}` (or it would vanish each time the character respawns), which `src/app/client/ui-controller.tsx` mounts inside a `RemProvider`: `main.client.ts` starts every controller in a `client/` file named `<name>-controller.ts` or `.tsx`. A new screen goes in the root inside its own `ErrorBoundary`, so a screen that throws shows a notice in its place (and warns with the component stack) while the others stay up, as a feature's panel does here:

```tsx
// src/app/client/app.tsx
import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { type DailyRewardController } from "../../features/daily-reward/client/daily-reward-controller";
import { DailyRewardPanel } from "../../features/daily-reward/client/daily-reward-panel";
import { ErrorBoundary } from "../../platform/ui/client/error-boundary";
import { useRem } from "../../platform/ui/client/use-rem";

export function App() {
	const rem = useRem();
	const dailyReward = Dependency<DailyRewardController>();
	return (
		<screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling}>
			<frame
				AnchorPoint={new Vector2(1, 0.5)}
				Position={new UDim2(1, -rem(1), 0.5, 0)}
				AutomaticSize={Enum.AutomaticSize.XY}
				BackgroundTransparency={1}
			>
				<ErrorBoundary>
					<DailyRewardPanel controller={dailyReward} />
				</ErrorBoundary>
			</frame>
		</screengui>
	);
}
```

The game's UI primitives are in `src/platform/ui/client/`: `Text`, `Panel` (a surface that lays its children out in a column or a row) and `Button` (`variant="primary"` for the one action a screen asks for, `"secondary"` for the rest), built on `theme.ts`, which holds the game's colours, fonts, text sizes and corners. Use them, so every screen looks the same, take colours and fonts from `theme` rather than writing new ones, and add a primitive there (with its story) when a second screen needs the same piece. The button plays a click in the UI sound group when pressed: `clickSound` gives one button another sound, or `false` for none, and `CLICK_SOUND` at the top of `button.tsx` is every button's, to replace with the game's own uploaded click. Play other UI sounds with `playSound(id, "UI")` from `src/platform/sound/client/sound.ts`. The controller that mounts the root:

```tsx
// src/app/client/ui-controller.tsx
import { Controller, type OnStart } from "@flamework/core";
import React, { StrictMode } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players } from "@rbxts/services";
import { RemProvider } from "../../platform/ui/client/use-rem";
import { App } from "./app";

@Controller()
export class UiController implements OnStart {
	onStart() {
		const root = createRoot(new Instance("Folder"));
		root.render(
			<StrictMode>
				<RemProvider>{createPortal(<App />, Players.LocalPlayer.WaitForChild("PlayerGui"))}</RemProvider>
			</StrictMode>,
		);
	}
}
```

Size everything in rem, not pixels: `const rem = useRem()` (from `use-rem.tsx`), then `UDim2.fromOffset(rem(12), rem(3))`, `TextSize={rem(theme.textSize.body)}`, `new UDim(0, rem(theme.radius))`. One rem is 16 pixels on a 1080p screen and follows the screen's size (`remFor` in `rem.ts`), so the same screen fits a phone and a monitor; `Scale` parts of a UDim and 1-pixel strokes stay as they are. To see a component on a phone, render it at a phone's size (`--viewport 844x390`): a story has no `RemProvider`, so its rem stays 16, and the picture shows whether the layout still fits.

The primitives' props are a screen's words, not Roblox's (`text`, `variant`, `onClick`): when a screen needs something a primitive can't do, add a prop to the primitive rather than copying it. Where no primitive fits, a component draws with its own instances, in the theme's colours and the rem:

```tsx
// src/features/daily-reward/client/streak-bar.tsx
import React from "@rbxts/react";
import { theme } from "../../../platform/ui/client/theme";
import { useRem } from "../../../platform/ui/client/use-rem";

export function StreakBar({ days }: { days: number }) {
	const rem = useRem();
	return (
		<frame Size={UDim2.fromOffset(rem(10), rem(0.5))} BackgroundColor3={theme.color.raised} BorderSizePixel={0}>
			<frame
				Size={UDim2.fromScale(math.clamp(days / 7, 0, 1), 1)}
				BackgroundColor3={theme.color.success}
				BorderSizePixel={0}
			/>
		</frame>
	);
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

React reads its dev flags once, when it first loads: `src/app/client/react-flags.ts` sets them (`__DEV__` in Studio, for React's checks and warnings), and `main.client.ts` imports it first, before anything that loads React; keep it first. For React DevTools, see the README. Each component has a story beside it, `<component>.story.tsx`, made with `CreateReactStory` from `@rbxts/ui-labs`. A story renders the component alone, so pass in through props what comes from controllers.

`mise run ui` renders every story offline and prints each picture's path. Open each picture you changed and look at it: text cut off, overlap, alignment, the empty state. A story that renders cleanly can still look wrong.

- To check that a component responds to input, click or type into its story: `mise run ui -- --story <path>.story.tsx --actions '[{"type":"click","node":"buy","t":0.2}]'` prints what the story printed and the picture's path. Actions also take `key`, `text`, `drag` and `wheel`, aimed at a node's name or `x`, `y`. A node is named after its React key (`buy` above), and a failed action lists the names there are.
- To render a story in another state, set its controls: `mise run ui -- --story <path>.story.tsx --controls '{"count":0}'`, rather than editing the story. `mise run ui -- --help` lists every option.
- To see what your change did to a component: `mise run ui -- diff HEAD --story <path>.story.tsx` renders it before and after, and writes `diff.png`. Do this for every change to how a component looks, and show the user both pictures. Add `--viewport 320x240` (any size) to render on a smaller or larger screen.

- Animate with `useMotion` from `@rbxts/pretty-react-hooks` and the game's springs in `springs.ts`: `const [scale, motion] = useMotion(1)`, `motion.spring(1.1, springs.bouncy)` in an event handler, `<uiscale Scale={scale} />`. The motion drives a binding, so nothing re-renders; `button.tsx` does this for hover and press. The same package has hooks for events, timers, debouncing and the previous value.
- A ref (`useRef`) is named `<name>Ref`: React's lint rules know it's a ref only by that name.
- A story renders inside a `Frame`, so a component whose root is a `ScreenGui` draws nothing.
- rur needs Roblox Studio's fonts to draw text; outside Windows and WSL, set `RUR_ROBLOX_CONTENT` (see `.env.example`). Without them, as in a cloud session, the pictures have no text: judge layout, size and overlap.
