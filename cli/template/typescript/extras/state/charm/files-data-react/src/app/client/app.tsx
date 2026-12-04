import React from "@rbxts/react";
import { useAtom } from "@rbxts/react-charm";
import { Coins } from "../../game/coins/client/coins";
import { getPlayerData } from "../../game/player-data/client/player-data";
import { Layer } from "../../platform/ui/client/layer";

export function App() {
	const data = useAtom(getPlayerData);
	return <Layer>{data && <Coins amount={data.coins} />}</Layer>;
}
