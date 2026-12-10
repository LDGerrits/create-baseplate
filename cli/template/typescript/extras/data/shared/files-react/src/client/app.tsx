import React from "@rbxts/react";
import { Coins } from "./coins/coins";
import { usePlayerData } from "./player-data/use-player-data";
import { Layer } from "./ui/layer";

export function App() {
	const data = usePlayerData();
	return <Layer>{data && <Coins amount={data.coins} />}</Layer>;
}
