// no-story: it connects CoinsHud to the player's data; coins-hud.story.tsx shows every state.
import React from "@rbxts/react";
import { MarketplaceService, Players } from "@rbxts/services";
import { usePlayerData } from "../../player-data/client/use-player-data";
import { COIN_SHOP } from "../shared/coins";
import { CoinsHud } from "./coins-hud";

/** The HUD with the local player's coins. Buying the pack is Roblox's prompt; the server grants it. */
export function CoinsScreen({ layoutOrder = 0 }: { layoutOrder?: number }) {
	const coins = usePlayerData()?.coins;
	const { packProductId } = COIN_SHOP;
	const buy =
		packProductId === undefined
			? undefined
			: () => {
					MarketplaceService.PromptProductPurchase(Players.LocalPlayer, packProductId);
				};
	return <CoinsHud coins={coins} onBuy={buy} packCoins={COIN_SHOP.packCoins} layoutOrder={layoutOrder} />;
}
