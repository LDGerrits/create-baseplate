import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { RemProvider } from "../ui/rem";
import { StreakBar } from "./streak-bar";

export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls: { days: 3 } }, ({ controls }) => (
	<RemProvider>
		<StreakBar days={controls.days} />
	</RemProvider>
));
