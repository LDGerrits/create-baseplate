import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { RemProvider } from "../ui/rem";
import { Coins } from "./coins";

export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls: { amount: 120 } }, ({ controls }) => (
	<RemProvider>
		<Coins amount={controls.amount} />
	</RemProvider>
));
