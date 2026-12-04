import React from "@rbxts/react";
import { useAtom } from "@rbxts/react-charm";
import { Coins } from "../ui/client/coins";
import { getPlayerData } from "./player-data";
import { Layer } from "../ui/client/layer";

export function App() {
	const data = useAtom(getPlayerData);
	return <Layer>{data && <Coins amount={data.coins} />}</Layer>;
}
