import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { Coins } from "./coins/coins";
import { type DailyRewardController } from "./daily-reward/daily-reward-controller";
import { DailyRewardPanel } from "./daily-reward/daily-reward-panel";
import { usePlayerData } from "./player-data/use-player-data";
import { RoundTimer } from "./round/round-timer";
import { Layer } from "./ui/layer";

export function App() {
	const data = usePlayerData();
	return (
		<Layer>
			{data && <Coins amount={data.coins} />}
			<RoundTimer />
			<DailyRewardPanel controller={Dependency<DailyRewardController>()} />
		</Layer>
	);
}
