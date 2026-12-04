import React from "@rbxts/react";
import { useRem } from "../../../platform/ui/client/rem";

export function StreakBar({ days }: { days: number }) {
	const rem = useRem();
	return (
		<frame Size={UDim2.fromOffset(rem(10), rem(0.5))} BackgroundColor3={Color3.fromRGB(60, 60, 60)} BorderSizePixel={0}>
			<frame
				Size={UDim2.fromScale(math.clamp(days / 7, 0, 1), 1)}
				BackgroundColor3={Color3.fromRGB(70, 170, 90)}
				BorderSizePixel={0}
			/>
		</frame>
	);
}
