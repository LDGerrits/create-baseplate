import Vide from "@rbxts/vide";
import { Button } from "../../../platform/ui/client/button";
import { Panel } from "../../../platform/ui/client/panel";
import { Text } from "../../../platform/ui/client/text";
import { useRem } from "../../../platform/ui/client/use-rem";

export interface CoinsHudProps {
	/** The player's coins; undefined until their data has arrived. */
	coins: () => number | undefined;
	/** Prompts the purchase of the coin pack; without it, there's no buy button. */
	onBuy?: (() => void) | undefined;
	/** How many coins the pack gives, for the button's label. */
	packCoins: number;
}

/** The player's coins in the top-right corner, with a button that buys more when the game sells them. */
export function CoinsHud({ coins, onBuy, packCoins }: CoinsHudProps) {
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
