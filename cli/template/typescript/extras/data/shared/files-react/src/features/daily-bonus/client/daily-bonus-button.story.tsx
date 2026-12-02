import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { DailyBonusButton } from "./daily-bonus-button";

export = CreateReactStory(
	{ react: React, reactRoblox: ReactRoblox, controls: { secondsLeft: 0, loaded: true } },
	({ controls }) => (
		<DailyBonusButton
			secondsLeft={controls.loaded ? controls.secondsLeft : undefined}
			onClaim={() => {
				print("claim");
			}}
		/>
	),
);
