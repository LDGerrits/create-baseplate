import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { type DailyRewardController } from "./daily-reward/daily-reward-controller";
import { DailyRewardPanel } from "./daily-reward/daily-reward-panel";
import { RoundTimer } from "./round/round-timer";
import { Layer } from "./ui/layer";

export function App() {
	return (
		<Layer>
			<RoundTimer />
			<DailyRewardPanel controller={Dependency<DailyRewardController>()} />
		</Layer>
	);
}
