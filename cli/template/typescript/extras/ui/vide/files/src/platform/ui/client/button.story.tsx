import { Choose, CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { Button } from "./button";

export = CreateVideStory(
	{ vide: Vide, controls: { text: "Play", enabled: true, variant: Choose(["primary", "secondary"]) } },
	({ controls }) => (
		<Button
			text={controls.text}
			enabled={controls.enabled}
			variant={controls.variant()}
			onClick={() => {
				print("clicked");
			}}
		/>
	),
);
