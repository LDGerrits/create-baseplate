import { signal } from "@rbxts/charm";
import type { PlayerData } from "../../shared/player-data/player-data";

export const [getPlayerData, setPlayerData] = signal<PlayerData>();
