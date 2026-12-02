import { Controller } from "@flamework/core";
import { DailyBonusNetwork } from "../shared/daily-bonus-network";

const events = DailyBonusNetwork.createClient({});

/** Sends the player's claim of the daily bonus; whether it was given shows in their data. */
@Controller()
export class DailyBonusController {
	claim() {
		events.claim.fire();
	}
}
