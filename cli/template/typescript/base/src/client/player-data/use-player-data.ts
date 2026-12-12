import { useSelector } from "@rbxts/react-reflex";
import { Players } from "@rbxts/services";
import { selectPlayerData } from "../../shared/player-data/player-data-slice";

const selectOwnData = selectPlayerData(Players.LocalPlayer.Name);

export function usePlayerData() {
	return useSelector(selectOwnData);
}
