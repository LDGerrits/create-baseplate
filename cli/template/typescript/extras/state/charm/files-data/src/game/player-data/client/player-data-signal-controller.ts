import { Controller, type OnStart } from "@flamework/core";
import { signal } from "@rbxts/charm";
import type { PlayerData } from "../shared/player-data";
import { type PlayerDataController } from "./player-data-controller";

/**
 * The player's own saved data as the server last sent it, undefined until the first copy arrives. UI
 * reads it with `useSignalState(playerData)`.
 */
const [playerData, setPlayerData] = signal<Readonly<PlayerData>>();
export { playerData };

/** Puts each copy of the player's data that the server sends into the `playerData` signal. */
@Controller()
export class PlayerDataSignalController implements OnStart {
	constructor(private readonly controller: PlayerDataController) {}

	onStart() {
		const arrived = this.controller.get();
		if (arrived !== undefined) setPlayerData(arrived);
		this.controller.changed.Connect((copy) => {
			setPlayerData(copy);
		});
	}
}
