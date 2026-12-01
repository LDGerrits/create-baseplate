import { Controller, type OnStart } from "@flamework/core";
import { store } from "../../store/client/client-store";
import { type PlayerDataController } from "./player-data-controller";

/** Puts each copy of the player's data that the server sends into the store's `playerData` slice. */
@Controller()
export class PlayerDataStoreController implements OnStart {
	constructor(private readonly playerData: PlayerDataController) {}

	onStart() {
		const arrived = this.playerData.get();
		if (arrived !== undefined) store.setPlayerData(arrived);
		this.playerData.changed.Connect((data) => {
			store.setPlayerData(data);
		});
	}
}
