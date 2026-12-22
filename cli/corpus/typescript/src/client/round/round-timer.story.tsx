import React from "@rbxts/react";
import { ReflexProvider } from "@rbxts/react-reflex";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { store } from "../store";
import { RemProvider } from "../ui/rem";
import { RoundTimer } from "./round-timer";

export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls: { secondsLeft: 30 } }, ({ controls }) => {
	store.setSecondsLeft(controls.secondsLeft);
	return (
		<ReflexProvider producer={store}>
			<RemProvider>
				<RoundTimer />
			</RemProvider>
		</ReflexProvider>
	);
});
