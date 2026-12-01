import { Dependency } from "@flamework/core";
import React from "@rbxts/react";
import { type DailyRewardController } from "../../features/daily-reward/client/daily-reward-controller";
import { DailyRewardPanel } from "../../features/daily-reward/client/daily-reward-panel";
import { ErrorBoundary } from "../../platform/ui/client/error-boundary";
import { useRem } from "../../platform/ui/client/use-rem";

export function App() {
	const rem = useRem();
	const dailyReward = Dependency<DailyRewardController>();
	return (
		<screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling}>
			<frame
				AnchorPoint={new Vector2(1, 0.5)}
				Position={new UDim2(1, -rem(1), 0.5, 0)}
				AutomaticSize={Enum.AutomaticSize.XY}
				BackgroundTransparency={1}
			>
				<ErrorBoundary>
					<DailyRewardPanel controller={dailyReward} />
				</ErrorBoundary>
			</frame>
		</screengui>
	);
}
