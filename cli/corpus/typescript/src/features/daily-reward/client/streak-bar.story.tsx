import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { StreakBar } from "./streak-bar";

export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls: { days: 3 } }, ({ controls }) => (
	<StreakBar days={controls.days} />
));
