import { Dependency } from "@flamework/core";
import { cleanup, source } from "@rbxts/vide";
import type { PlayerData } from "../shared/player-data";
import { type PlayerDataController } from "./player-data-controller";

/** A source of the local player's own saved data as the server last sent it, undefined until the first copy arrives. */
export function usePlayerData(): () => Readonly<PlayerData> | undefined {
	const controller = Dependency<PlayerDataController>();
	const data = source<Readonly<PlayerData> | undefined>(controller.get());
	const connection = controller.changed.Connect((copy) => {
		data(copy);
	});
	cleanup(() => {
		connection.Disconnect();
	});
	return data;
}
