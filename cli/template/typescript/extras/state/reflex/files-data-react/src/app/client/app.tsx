import React from "@rbxts/react";
import { useSelector } from "@rbxts/react-reflex";
import { Players } from "@rbxts/services";
import { Coins } from "../../game/coins/client/coins";
import { selectPlayerData } from "../../game/player-data/shared/player-data-slice";
import { Layer } from "../../platform/ui/client/layer";

const selectOwnData = selectPlayerData(Players.LocalPlayer.Name);

export function App() {
	const data = useSelector(selectOwnData);
	return <Layer>{data && <Coins amount={data.coins} />}</Layer>;
}
