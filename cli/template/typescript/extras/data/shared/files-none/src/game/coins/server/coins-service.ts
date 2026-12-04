// no-spec: a timer that gives every player a coin each minute.
import { type OnStart, Service } from "@flamework/core";
import { Players } from "@rbxts/services";
import { type PlayerDataService } from "../../player-data/server/player-data-service";

@Service()
export class CoinsService implements OnStart {
	constructor(private readonly playerData: PlayerDataService) {}

	onStart() {
		for (;;) {
			task.wait(60);
			for (const player of Players.GetPlayers()) {
				this.playerData.update(player, (data) => ({ ...data, coins: data.coins + 1 }));
			}
		}
	}
}
