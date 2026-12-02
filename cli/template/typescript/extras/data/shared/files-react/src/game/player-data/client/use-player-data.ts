import { Dependency } from "@flamework/core";
import { useEffect, useState } from "@rbxts/react";
import type { PlayerData } from "../shared/player-data";
import { type PlayerDataController } from "./player-data-controller";

/** The local player's own saved data as the server last sent it, undefined until the first copy arrives. */
export function usePlayerData(): Readonly<PlayerData> | undefined {
	const controller = Dependency<PlayerDataController>();
	const [data, setData] = useState(controller.get());
	useEffect(() => {
		setData(controller.get());
		const connection = controller.changed.Connect(setData);
		return () => {
			connection.Disconnect();
		};
	}, [controller]);
	return data;
}
