import { signal } from "@rbxts/charm";
import type { PlayerData } from "../../shared/player-data/player-data";

const [getAllPlayerData, setAllPlayerData] = signal<{ readonly [name: string]: PlayerData | undefined }>({});

export function getPlayerData(name: string) {
	return getAllPlayerData()[name];
}

export function setPlayerData(name: string, data: PlayerData | undefined) {
	setAllPlayerData((all) => ({ ...all, [name]: data }));
}

export function updatePlayerData(name: string, update: (data: PlayerData) => PlayerData) {
	const data = getPlayerData(name);
	if (data) setPlayerData(name, update(data));
}
