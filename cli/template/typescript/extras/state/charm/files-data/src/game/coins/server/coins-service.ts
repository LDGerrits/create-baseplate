// no-spec: a timer that gives every player a coin each minute.
import { type OnStart, Service } from "@flamework/core";
import { Players } from "@rbxts/services";
import { updatePlayerData } from "../../player-data/server/player-data-state";

@Service()
export class CoinsService implements OnStart {
	onStart() {
		for (;;) {
			task.wait(60);
			for (const player of Players.GetPlayers()) {
				updatePlayerData(player.Name, (data) => ({ ...data, coins: data.coins + 1 }));
			}
		}
	}
}
