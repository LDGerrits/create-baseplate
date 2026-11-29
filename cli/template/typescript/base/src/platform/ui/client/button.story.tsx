import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { Button } from "./button";

export = CreateReactStory(
	{ react: React, reactRoblox: ReactRoblox, controls: { text: "Play", enabled: true } },
	({ controls }) => (
		<Button
			text={controls.text}
			enabled={controls.enabled}
			onClick={() => {
				print("clicked");
			}}
		/>
	),
);
