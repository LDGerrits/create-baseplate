import { useSelector } from "@rbxts/react-reflex";
import type { PlayerData } from "../shared/player-data";
import { selectPlayerData } from "./player-data-slice";

/** The local player's own saved data as the server last sent it, undefined until the first copy arrives. */
export function usePlayerData(): Readonly<PlayerData> | undefined {
	return useSelector(selectPlayerData);
}
