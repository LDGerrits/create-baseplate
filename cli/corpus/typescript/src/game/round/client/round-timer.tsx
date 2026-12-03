import React from "@rbxts/react";
import { useSelector } from "@rbxts/react-reflex";
import { Text } from "../../../platform/ui/client/text";
import { selectSecondsLeft } from "./round-slice";

export function RoundTimer() {
	const secondsLeft = useSelector(selectSecondsLeft);
	return <Text text={secondsLeft === undefined ? "Waiting for players" : `${secondsLeft}s left`} size="title" />;
}
