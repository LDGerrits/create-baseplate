import { type OnStart, Service } from "@flamework/core";
import { Janitor } from "@rbxts/janitor";
import { CollectionService, Players } from "@rbxts/services";
import { type CoinsService } from "../../../game/coins/server/coins-service";

/** Parts with this tag are coins a player picks up by touching them. */
export const COIN_PICKUP_TAG = "CoinPickup";
export const PICKUP_COINS = 10;
export const RESPAWN_SECONDS = 5;

/** Gives coins to a player who touches a coin pickup, which then hides until it respawns. */
@Service()
export class CoinPickupService implements OnStart {
	private readonly taken = new Set<BasePart>();
	private readonly janitors = new Map<Instance, Janitor<{ respawn: thread; restore: () => void }>>();

	constructor(private readonly coins: CoinsService) {}

	onStart() {
		CollectionService.GetInstanceAddedSignal(COIN_PICKUP_TAG).Connect((coin) => {
			this.watch(coin);
		});
		CollectionService.GetInstanceRemovedSignal(COIN_PICKUP_TAG).Connect((coin) => {
			this.unwatch(coin);
		});
		for (const coin of CollectionService.GetTagged(COIN_PICKUP_TAG)) this.watch(coin);
	}

	watch(coin: Instance) {
		if (!coin.IsA("BasePart")) return;
		const janitor = new Janitor<{ respawn: thread; restore: () => void }>();
		this.janitors.set(coin, janitor);
		janitor.Add(() => this.taken.delete(coin), true);
		janitor.Add(
			coin.Touched.Connect((hit) => {
				const character = hit.Parent;
				if (character === undefined || !character.IsA("Model")) return;
				const humanoid = character.FindFirstChildOfClass("Humanoid");
				if (!humanoid || humanoid.Health <= 0) return;
				const player = this.playerOf(character);
				if (player) this.collect(coin, player);
			}),
		);
	}

	/** Stops watching a part that lost its tag, showing it again if it was taken. */
	unwatch(coin: Instance) {
		this.janitors.get(coin)?.Destroy();
		this.janitors.delete(coin);
	}

	playerOf(character: Model): Player | undefined {
		return Players.GetPlayerFromCharacter(character);
	}

	/** Gives the player the coin's coins and hides it until it respawns. False when it is already taken. */
	collect(coin: BasePart, player: Player): boolean {
		// A character touches with several parts at once; only the first one counts.
		if (this.taken.has(coin)) return false;
		if (!this.coins.earn(player, PICKUP_COINS)) return false;
		this.taken.add(coin);

		const transparency = coin.Transparency;
		coin.Transparency = 1;
		let restored = false;
		const restore = () => {
			if (restored) return;
			restored = true;
			coin.Transparency = transparency;
			this.taken.delete(coin);
		};
		const respawn = task.delay(RESPAWN_SECONDS, restore);
		const janitor = this.janitors.get(coin);
		janitor?.Add(restore, true, "restore");
		janitor?.Add(respawn, true, "respawn");
		return true;
	}
}
