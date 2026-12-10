import { useAtom } from "@rbxts/vide-charm";
import { getPlayerData } from "./player-data-state";

export function usePlayerData() {
	return useAtom(getPlayerData);
}
