import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { Choose, CreateReactStory } from "@rbxts/ui-labs";
import { Text } from "./text";

export = CreateReactStory(
	{
		react: React,
		reactRoblox: ReactRoblox,
		controls: { text: "Coins: 120", size: Choose(["body", "small", "title"]), bold: false },
	},
	({ controls }) => <Text text={controls.text} size={controls.size} bold={controls.bold} />,
);
