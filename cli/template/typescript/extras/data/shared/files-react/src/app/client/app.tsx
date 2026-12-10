import React from "@rbxts/react";
import { Coins } from "../../coins/client/coins";
import { usePlayerData } from "../../player-data/client/use-player-data";
import { Layer } from "../../ui/client/layer";

export function App() {
	const data = usePlayerData();
	return <Layer>{data && <Coins amount={data.coins} />}</Layer>;
}
