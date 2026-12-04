import React from "@rbxts/react";
import { useSelector } from "@rbxts/react-reflex";
import { Players } from "@rbxts/services";
import { Coins } from "../ui/client/coins";
import { selectPlayerData } from "../shared/player-data-slice";
import { Layer } from "../ui/client/layer";

const selectOwnData = selectPlayerData(Players.LocalPlayer.Name);

export function App() {
	const data = useSelector(selectOwnData);
	return <Layer>{data && <Coins amount={data.coins} />}</Layer>;
}
