import { CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { CoinsHud } from "./coins-hud";

export = CreateVideStory(
	{ vide: Vide, controls: { coins: 120, loaded: true, onSale: true } },
	({ controls }) => (
		<CoinsHud
			packCoins={100}
			coins={() => (controls.loaded() ? controls.coins() : undefined)}
			onBuy={
				controls.onSale()
					? () => {
							print("buy");
						}
					: undefined
			}
		/>
	),
);
