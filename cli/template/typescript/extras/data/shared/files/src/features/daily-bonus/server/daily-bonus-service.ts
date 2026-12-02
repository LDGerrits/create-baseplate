import { type OnStart, Service } from "@flamework/core";
import { type CoinsService } from "../../../game/coins/server/coins-service";
import { type PlayerDataService } from "../../../game/player-data/server/player-data-service";
import { rateLimit } from "../../../platform/network/server/rate-limit";
import { DAILY_BONUS_COINS, secondsUntilBonus } from "../shared/daily-bonus";
import { DailyBonusNetwork } from "../shared/daily-bonus-network";

const events = DailyBonusNetwork.createServer({ middleware: { claim: [rateLimit(1)] } });

/** Gives each player coins once a day, when they ask. When they last claimed is saved, so it holds across servers. */
@Service()
export class DailyBonusService implements OnStart {
	constructor(
		private readonly playerData: PlayerDataService,
		private readonly coins: CoinsService,
	) {}

	onStart() {
		events.claim.connect((player) => {
			this.claim(player);
		});
	}

	/** Gives the player the bonus if a day has passed since their last one. False when it hasn't, or their data isn't loaded. */
	claim(player: Player, now = os.time()): boolean {
		const data = this.playerData.get(player.UserId);
		if (data === undefined || secondsUntilBonus(data.lastDailyBonus, now) > 0) return false;
		this.playerData.update(player.UserId, (current) => ({ ...current, lastDailyBonus: now }));
		return this.coins.grant(player, DAILY_BONUS_COINS);
	}
}
