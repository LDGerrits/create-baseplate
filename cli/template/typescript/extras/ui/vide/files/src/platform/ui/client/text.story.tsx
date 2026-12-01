import { Choose, CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { Text } from "./text";

export = CreateVideStory(
	{ vide: Vide, controls: { text: "Coins: 120", size: Choose(["body", "small", "title"]), bold: false } },
	({ controls }) => <Text text={controls.text} size={controls.size()} bold={controls.bold()} />,
);
