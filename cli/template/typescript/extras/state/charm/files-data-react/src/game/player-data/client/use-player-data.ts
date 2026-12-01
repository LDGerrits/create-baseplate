import { useSignalState } from "@rbxts/react-charm";
import type { PlayerData } from "../shared/player-data";
import { playerData } from "./player-data-signal-controller";

/** The local player's own saved data as the server last sent it, undefined until the first copy arrives. */
export function usePlayerData(): Readonly<PlayerData> | undefined {
	return useSignalState(playerData);
}
