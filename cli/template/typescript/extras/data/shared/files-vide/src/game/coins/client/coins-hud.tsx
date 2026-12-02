import Vide from "@rbxts/vide";
import { Button } from "../../../platform/ui/client/button";
import { Panel } from "../../../platform/ui/client/panel";
import { Text } from "../../../platform/ui/client/text";

export interface CoinsHudProps {
	/** The player's coins; undefined until their data has arrived. */
	coins: () => number | undefined;
	/** Prompts the purchase of the coin pack; without it, there's no buy button. */
	onBuy?: (() => void) | undefined;
	/** How many coins the pack gives, for the button's label. */
	packCoins: number;
	layoutOrder?: number;
}

/** The player's coins, with a button that buys more when the game sells them. */
export function CoinsHud({ coins, onBuy, packCoins, layoutOrder = 0 }: CoinsHudProps) {
	const label = () => {
		const count = coins();
		return count === undefined ? "…" : `${count} coins`;
	};
	return (
		<Panel direction="row" layoutOrder={layoutOrder}>
			<Text text={label} size="title" bold={true} layoutOrder={1} />
			{onBuy === undefined ? undefined : (
				<Button text={`Buy ${packCoins}`} variant="secondary" onClick={onBuy} layoutOrder={2} />
			)}
		</Panel>
	);
}
