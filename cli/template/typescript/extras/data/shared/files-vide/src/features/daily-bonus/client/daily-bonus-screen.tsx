// no-story: it connects DailyBonusButton to the player's data and the server; its story shows every state.
import { Dependency } from "@flamework/core";
import Vide, { cleanup, source } from "@rbxts/vide";
import { usePlayerData } from "../../../game/player-data/client/use-player-data";
import { secondsUntilBonus } from "../shared/daily-bonus";
import { DailyBonusButton } from "./daily-bonus-button";
import { type DailyBonusController } from "./daily-bonus-controller";

/** The daily bonus button for the local player, counting down to the next bonus each second. */
export function DailyBonusScreen({ layoutOrder = 0 }: { layoutOrder?: number }) {
	const data = usePlayerData();
	const now = source(os.time());
	const ticking = task.spawn(() => {
		for (;;) {
			task.wait(1);
			now(os.time());
		}
	});
	cleanup(() => {
		task.cancel(ticking);
	});
	const controller = Dependency<DailyBonusController>();
	const secondsLeft = () => {
		const lastClaim = data()?.lastDailyBonus;
		return lastClaim === undefined ? undefined : secondsUntilBonus(lastClaim, now());
	};
	return (
		<DailyBonusButton
			secondsLeft={secondsLeft}
			onClaim={() => {
				controller.claim();
			}}
			layoutOrder={layoutOrder}
		/>
	);
}
