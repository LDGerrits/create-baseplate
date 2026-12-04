// no-spec: a timer that gives every player a coin each minute.
import { type OnStart, Service } from "@flamework/core";
import { Players } from "@rbxts/services";
import { store } from "../../store/server/store";

@Service()
export class CoinsService implements OnStart {
	onStart() {
		for (;;) {
			task.wait(60);
			for (const player of Players.GetPlayers()) store.addCoins(player.Name, 1);
		}
	}
}
