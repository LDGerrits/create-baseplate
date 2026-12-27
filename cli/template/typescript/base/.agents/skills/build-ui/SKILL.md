---
name: build-ui
description: Build, restyle or check the game's UI: components, their stories and pictures, the UI root, small screens, clicks. Use for a HUD, a screen, a menu or a button, or when UI looks wrong.
---

# Build UI

The UI is React, from `@rbxts/react`. After starting Flamework, `src/client/runtime.client.tsx` mounts the root, `<App />` (`src/client/app.tsx`) inside `<Providers>` (`src/client/providers.tsx`, the contexts every screen reads).

## Stories

A story, `<component>.story.tsx` beside its component, renders it alone with `CreateReactStory` from `@rbxts/ui-labs`, and gives it what it shows through its controls. Copy one that's there. Give a component each state it shows (open, empty, a count) as a prop, so a story's controls reach it and its picture shows it.

- Put the providers the component reads around it. Without `<RemProvider>`, `useRem` gives the same sizes at every `--viewport`, so a phone's picture shows them too large.

## Look at it

`mise run ui` renders every story offline and prints each picture's path; `mise run ui --filter <name>` renders the ones whose path matches. Open each picture you changed: text cut off, overlap, alignment, the empty state. A story that renders cleanly can still look wrong.

- **Another state:** `mise run ui --story <path>.story.tsx --controls '{"amount":0}'` sets its controls, rather than editing the story.
- **Clicks and keys:** `mise run ui --story <path>.story.tsx --actions '[{"type":"click","node":"<key>","t":0.2}]'` prints what the story printed and the picture's path. Actions also take `key`, `text`, `drag` and `wheel`, aimed at a node's name or `x`, `y`. A node is named after its React key; a failed action lists the names there are.
- **Before and after:** `mise run ui diff HEAD --story <path>.story.tsx` renders it at both and writes `diff.png`. Both use the packages installed now. Show the user both pictures when you change how an existing component looks.
- **Screen size:** `--viewport 844x390`, any size (that one is a phone's). The picture is taken after 1 s; `--time 0.2` catches what has faded by then. `mise run ui --help` lists every option.
- **On a phone, in the game:** the real screen with its touch buttons and notch, in Studio: `.agents/skills/drive-studio/phones.md`.
- **Fonts:** r-interface takes Roblox's fonts from the Roblox Studio on this machine; without one, see `.env.example` for the variable to set. Without them the pictures have no text: judge layout, size and overlap.

## React in roblox-ts

- React 17 has no `useSyncExternalStore`: to show a value that changes outside React, subscribe in a `useEffect` and keep it in `useState`.
- `exactOptionalPropertyTypes` is on, so a prop that may be passed `undefined` is typed `amount?: number | undefined`.
- React reads its dev flags once, when it first loads: `src/client/react-config.ts` sets them, and the runtime imports it first; keep it first.
- A ref (`useRef`) is named `<name>Ref`: React's lint rules know it's a ref only by that name.

## State from the store

A component reads the store with `useSelector(selectSecondsLeft)` from `@rbxts/react-reflex`. A slice only the client holds, such as a round's time the client counts down, joins the client's store alone, and a controller puts what the server sends into it with its action (`store.setSecondsLeft(seconds)`):

```ts
// src/client/round/round-slice.ts
import { createProducer } from "@rbxts/reflex";

export interface RoundState {
	readonly secondsLeft: number | undefined;
}

const initialState: RoundState = { secondsLeft: undefined };

export const roundSlice = createProducer(initialState, {
	setSecondsLeft: (state, secondsLeft: number | undefined): RoundState => ({ ...state, secondsLeft }),
});

export const selectSecondsLeft = (state: { readonly round: RoundState }) => state.round.secondsLeft;
```

```ts
// src/client/store.ts
import { combineProducers, createBroadcastReceiver } from "@rbxts/reflex";
import { RunService } from "@rbxts/services";
import { roundSlice } from "./round/round-slice";
import { slices } from "../shared/slices";
import { StoreNetwork } from "../shared/store-network";

const events = StoreNetwork.createClient({});

const receiver = createBroadcastReceiver({ start: () => events.start.fire() });

events.dispatch.connect((actions) => receiver.dispatch(actions));

export const store = combineProducers({ ...slices, round: roundSlice });
if (RunService.IsRunning()) store.applyMiddleware(receiver.middleware);
```
