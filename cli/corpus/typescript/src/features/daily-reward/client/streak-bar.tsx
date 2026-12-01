import React from "@rbxts/react";
import { theme } from "../../../platform/ui/client/theme";
import { useRem } from "../../../platform/ui/client/use-rem";

export function StreakBar({ days }: { days: number }) {
	const rem = useRem();
	return (
		<frame Size={UDim2.fromOffset(rem(10), rem(0.5))} BackgroundColor3={theme.color.raised} BorderSizePixel={0}>
			<frame
				Size={UDim2.fromScale(math.clamp(days / 7, 0, 1), 1)}
				BackgroundColor3={theme.color.success}
				BorderSizePixel={0}
			/>
		</frame>
	);
}
