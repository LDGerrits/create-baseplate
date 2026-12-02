import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { CoinsHud } from "./coins-hud";

export = CreateReactStory(
	{ react: React, reactRoblox: ReactRoblox, controls: { coins: 120, loaded: true, onSale: true } },
	({ controls }) => (
		<CoinsHud
			packCoins={100}
			coins={controls.loaded ? controls.coins : undefined}
			onBuy={
				controls.onSale
					? () => {
							print("buy");
						}
					: undefined
			}
		/>
	),
);
