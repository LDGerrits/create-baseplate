import { MarketplaceService, Players } from "@rbxts/services";
import Vide from "@rbxts/vide";
import { Button } from "../../../platform/ui/client/button";
import { Panel } from "../../../platform/ui/client/panel";
import { Text } from "../../../platform/ui/client/text";
import { useRem } from "../../../platform/ui/client/use-rem";
import { usePlayerData } from "../../player-data/client/use-player-data";
import { COIN_SHOP } from "../shared/coins";

export interface CoinsHudProps {
	/** The player's coins; undefined until their data has arrived. */
	coins: () => number | undefined;
	/** Prompts the purchase of the coin pack; without it, there's no buy button. */
	onBuy?: (() => void) | undefined;
	packCoins?: number;
}

/** The player's coins in the top-right corner, with a button that buys more when the game sells them. */
export function CoinsHud({ coins, onBuy, packCoins = COIN_SHOP.packCoins }: CoinsHudProps) {
	const rem = useRem();
	const label = () => {
		const count = coins();
		return count === undefined ? "…" : `${count} coins`;
	};
	return (
		<Panel anchorPoint={new Vector2(1, 0)} position={() => new UDim2(1, -rem(1), 0, rem(1))} direction="row">
			<Text text={label} size="title" bold={true} layoutOrder={1} />
			{onBuy === undefined ? undefined : (
				<Button text={`Buy ${packCoins}`} variant="secondary" onClick={onBuy} layoutOrder={2} />
			)}
		</Panel>
	);
}

/** The HUD with the local player's coins. Buying the pack is Roblox's prompt; the server grants it. */
export function CoinsScreen() {
	const data = usePlayerData();
	const { packProductId } = COIN_SHOP;
	const buy =
		packProductId === undefined
			? undefined
			: () => {
					MarketplaceService.PromptProductPurchase(Players.LocalPlayer, packProductId);
				};
	return <CoinsHud coins={() => data()?.coins} onBuy={buy} />;
}
