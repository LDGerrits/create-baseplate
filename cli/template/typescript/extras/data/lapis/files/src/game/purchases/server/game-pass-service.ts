import { type OnStart, Service } from "@flamework/core";
import { MarketplaceService, Players } from "@rbxts/services";
import { type OnPlayerLoaded } from "../../player-data/server/player-data-service";

/** Whether Roblox says the user owns the game pass. It yields. */
export type PassCheck = (userId: number, passId: number) => boolean;

const ATTEMPTS = 3;

const ownsOnRoblox: PassCheck = (userId, passId) => {
	// The types ask for a `User`, Roblox's newer user value; a player's UserId is what the call takes.
	const user = userId as unknown as User;
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		const [ok, owns] = pcall(() => MarketplaceService.UserOwnsGamePassAsync(user, passId));
		if (ok) return owns;
		if (attempt < ATTEMPTS) task.wait(attempt);
		else warn(`Couldn't check whether player ${userId} owns game pass ${passId}: ${tostring(owns)}`);
	}
	return false;
};

/** The game's game passes: features register what each does for a player who owns it. */
@Service()
export class GamePassService implements OnStart, OnPlayerLoaded {
	private readonly passes = new Map<number, (player: Player) => void>();
	private readonly loadedPlayers = new Set<Player>();
	private readonly owned = new Map<Player, Set<number>>();
	private passCheck: PassCheck = ownsOnRoblox;

	/** A service that asks `passCheck` instead of Roblox whether a player owns a game pass, for specs. */
	static withPassCheck(passCheck: PassCheck) {
		const service = new GamePassService();
		service.passCheck = passCheck;
		return service;
	}

	onStart() {
		MarketplaceService.PromptGamePassPurchaseFinished.Connect((player, passId, purchased) => {
			if (purchased) this.grant(player, passId);
		});
		Players.PlayerRemoving.Connect((player) => {
			this.forget(player);
		});
	}

	/**
	 * Runs `onOwned` for each player who owns game pass `passId`: once their data has loaded (Roblox is
	 * asked then), and as soon as one buys it in the game. A pass is registered once.
	 */
	register(passId: number, onOwned: (player: Player) => void) {
		if (this.passes.has(passId)) error(`Game pass ${passId} is already registered`, 2);
		this.passes.set(passId, onOwned);
		for (const player of this.loadedPlayers)
			task.spawn(() => {
				this.check(player, passId);
			});
	}

	/** Whether the player owns the game pass, as this server knows it: checked when they loaded, or bought here. */
	owns(player: Player, passId: number): boolean {
		return this.owned.get(player)?.has(passId) ?? false;
	}

	onPlayerLoaded(player: Player) {
		this.loadedPlayers.add(player);
		for (const [passId] of this.passes)
			task.spawn(() => {
				this.check(player, passId);
			});
	}

	/** Records that a player in the game owns the pass and runs its handler, once per player and pass. */
	grant(player: Player, passId: number) {
		if (!this.loadedPlayers.has(player)) return;
		const owned = this.owned.get(player) ?? new Set<number>();
		if (owned.has(passId)) return;
		owned.add(passId);
		this.owned.set(player, owned);
		this.passes.get(passId)?.(player);
	}

	/** Drops what the service holds for a player who left. */
	forget(player: Player) {
		this.loadedPlayers.delete(player);
		this.owned.delete(player);
	}

	private check(player: Player, passId: number) {
		if (this.passCheck(player.UserId, passId)) this.grant(player, passId);
	}
}
