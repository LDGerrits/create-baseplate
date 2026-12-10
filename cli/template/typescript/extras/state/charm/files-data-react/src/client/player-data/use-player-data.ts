import { useAtom } from "@rbxts/react-charm";
import { getPlayerData } from "./player-data-state";

export function usePlayerData() {
	return useAtom(getPlayerData);
}
