import React from "@rbxts/react";
import { useSelector } from "@rbxts/react-reflex";
import { useRem } from "../../../platform/ui/client/rem";
import { selectSecondsLeft } from "./round-slice";

export function RoundTimer() {
	const rem = useRem();
	const secondsLeft = useSelector(selectSecondsLeft);
	return (
		<textlabel
			Text={secondsLeft === undefined ? "Waiting for players" : `${secondsLeft}s left`}
			FontFace={Font.fromEnum(Enum.Font.BuilderSansBold)}
			TextSize={rem(2)}
			TextColor3={new Color3(1, 1, 1)}
			BackgroundTransparency={1}
			AnchorPoint={new Vector2(0.5, 0)}
			Position={new UDim2(0.5, 0, 0, rem(1))}
			AutomaticSize="XY"
		/>
	);
}
