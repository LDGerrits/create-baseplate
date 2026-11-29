import { CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { Button } from "./button";

export = CreateVideStory({ vide: Vide, controls: { text: "Play", enabled: true } }, ({ controls }) => (
	<Button
		text={controls.text}
		enabled={controls.enabled}
		onClick={() => {
			print("clicked");
		}}
	/>
));
