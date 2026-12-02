// no-story: it connects DailyBonusButton to the player's data and the server; its story shows every state.
import { Dependency } from "@flamework/core";
import { Workspace } from "@rbxts/services";
import Vide, { cleanup, source } from "@rbxts/vide";
import { usePlayerData } from "../../../game/player-data/client/use-player-data";
import { secondsUntilBonus } from "../shared/daily-bonus";
import { DailyBonusButton } from "./daily-bonus-button";
import { type DailyBonusController } from "./daily-bonus-controller";

// The server saves the claim's time by its clock; the device's own can be minutes off.
const serverTime = () => math.floor(Workspace.GetServerTimeNow());

/** The daily bonus button for the local player, counting down to the next bonus each second. */
export function DailyBonusScreen({ layoutOrder = 0 }: { layoutOrder?: number }) {
	const data = usePlayerData();
	const now = source(serverTime());
	const ticking = task.spawn(() => {
		for (;;) {
			task.wait(1);
			now(serverTime());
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
