// no-story: it connects DailyBonusButton to the player's data and the server; its story shows every state.
import { Dependency } from "@flamework/core";
import { useInterval } from "@rbxts/pretty-react-hooks";
import React, { useState } from "@rbxts/react";
import { Workspace } from "@rbxts/services";
import { usePlayerData } from "../../../game/player-data/client/use-player-data";
import { secondsUntilBonus } from "../shared/daily-bonus";
import { DailyBonusButton } from "./daily-bonus-button";
import { type DailyBonusController } from "./daily-bonus-controller";

// The server saves the claim's time by its clock; the device's own can be minutes off.
const serverTime = () => math.floor(Workspace.GetServerTimeNow());

/** The daily bonus button for the local player, counting down to the next bonus each second. */
export function DailyBonusScreen({ layoutOrder = 0 }: { layoutOrder?: number }) {
	const lastClaim = usePlayerData()?.lastDailyBonus;
	const [now, setNow] = useState(serverTime);
	useInterval(() => {
		setNow(serverTime());
	}, 1);
	const controller = Dependency<DailyBonusController>();
	return (
		<DailyBonusButton
			secondsLeft={lastClaim === undefined ? undefined : secondsUntilBonus(lastClaim, now)}
			onClaim={() => {
				controller.claim();
			}}
			layoutOrder={layoutOrder}
		/>
	);
}
