import React, { useEffect, useState } from "@rbxts/react";
import { DailyRewardButton } from "./daily-reward-button";
import { type DailyRewardController } from "./daily-reward-controller";

export function DailyRewardPanel({ controller }: { controller: DailyRewardController }) {
	const [reward, setReward] = useState(controller.reward);
	useEffect(() => {
		setReward(controller.reward);
		return controller.subscribe(setReward);
	}, [controller]);
	return (
		<DailyRewardButton
			reward={reward}
			onClaim={() => {
				controller.claim();
			}}
		/>
	);
}
