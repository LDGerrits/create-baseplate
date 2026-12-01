import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { Choose, CreateReactStory } from "@rbxts/ui-labs";
import { Button } from "./button";

export = CreateReactStory(
	{
		react: React,
		reactRoblox: ReactRoblox,
		controls: { text: "Play", enabled: true, variant: Choose(["primary", "secondary"]) },
	},
	({ controls }) => (
		<Button
			text={controls.text}
			enabled={controls.enabled}
			variant={controls.variant}
			onClick={() => {
				print("clicked");
			}}
		/>
	),
);
