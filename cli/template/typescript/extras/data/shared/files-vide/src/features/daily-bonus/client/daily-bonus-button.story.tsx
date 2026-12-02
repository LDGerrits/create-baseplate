import { CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { DailyBonusButton } from "./daily-bonus-button";

export = CreateVideStory({ vide: Vide, controls: { secondsLeft: 0, loaded: true } }, ({ controls }) => (
	<DailyBonusButton
		secondsLeft={() => (controls.loaded() ? controls.secondsLeft() : undefined)}
		onClaim={() => {
			print("claim");
		}}
	/>
));
