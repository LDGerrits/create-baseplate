import React from "@rbxts/react";
import { DailyBonusScreen } from "../../features/daily-bonus/client/daily-bonus-screen";
import { CoinsScreen } from "../../game/coins/client/coins-screen";
import { ErrorBoundary } from "../../platform/ui/client/error-boundary";
import { useRem } from "../../platform/ui/client/use-rem";

/**
 * The game's UI root: one ScreenGui, kept across respawns, holding every screen. It places the
 * screens; add a feature's screen here, imported from its client folder, each inside its own
 * `ErrorBoundary`, so a screen that fails leaves the others on screen.
 */
export function App() {
	const rem = useRem();
	return (
		<screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling}>
			<frame
				AnchorPoint={new Vector2(1, 0)}
				Position={new UDim2(1, -rem(1), 0, rem(1))}
				AutomaticSize={Enum.AutomaticSize.XY}
				BackgroundTransparency={1}
			>
				<uilistlayout
					HorizontalAlignment={Enum.HorizontalAlignment.Right}
					Padding={new UDim(0, rem(0.5))}
					SortOrder={Enum.SortOrder.LayoutOrder}
				/>
				<ErrorBoundary>
					<CoinsScreen layoutOrder={1} />
				</ErrorBoundary>
				<ErrorBoundary>
					<DailyBonusScreen layoutOrder={2} />
				</ErrorBoundary>
			</frame>
		</screengui>
	);
}
