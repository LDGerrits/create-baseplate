import { type OnStart, Service } from "@flamework/core";
import { type GamePassService } from "../../../game/purchases/server/game-pass-service";

// The pass's id on the Creator Hub.
export const SPEED_PASS_ID = 0;

@Service()
export class SpeedPassService implements OnStart {
	constructor(private readonly gamePasses: GamePassService) {}

	onStart() {
		this.gamePasses.register(SPEED_PASS_ID, (player) => {
			player.SetAttribute("FastRunner", true);
		});
	}
}
