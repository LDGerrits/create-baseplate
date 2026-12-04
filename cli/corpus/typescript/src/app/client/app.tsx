import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { type DailyRewardController } from "../../features/daily-reward/client/daily-reward-controller";
import { DailyRewardPanel } from "../../features/daily-reward/client/daily-reward-panel";
import { RoundTimer } from "../../game/round/client/round-timer";
import { Layer } from "../../platform/ui/client/layer";

export function App() {
	return (
		<Layer>
			<RoundTimer />
			<DailyRewardPanel controller={Dependency<DailyRewardController>()} />
		</Layer>
	);
}
