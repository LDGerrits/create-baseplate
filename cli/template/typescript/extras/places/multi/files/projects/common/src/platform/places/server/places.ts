import { AssetService, TeleportService } from "@rbxts/services";

// Retries as Roblox's guide to teleports advises: a failed call a few times, a second apart, and a
// teleport that started but failed (TeleportInitFailed) again, after longer when the place was flooded.
const ATTEMPTS = 5;
const RETRY_DELAY = 1;
const FLOOD_DELAY = 15;

export type FailedTeleport = (
	player: Player,
	result: Enum.TeleportResult,
	message: string,
	placeId: number,
	options?: TeleportOptions,
) => void;

/** What `Places` needs from Roblox; a spec gives its own, since ree has neither service. */
export interface PlaceServices {
	readonly gamePlaces: () => Pages<{ Name: string; PlaceId: number }>;
	readonly teleport: (placeId: number, players: Player[], options?: TeleportOptions) => TeleportAsyncResult;
	readonly onTeleportFailed: (handler: FailedTeleport) => void;
	readonly wait: (seconds: number) => void;
}

const roblox: PlaceServices = {
	gamePlaces: () => AssetService.GetGamePlacesAsync(),
	teleport: (placeId, players, options) => TeleportService.TeleportAsync(placeId, players, options),
	onTeleportFailed: (handler) => {
		TeleportService.TeleportInitFailed.Connect(handler);
	},
	wait: (seconds) => {
		task.wait(seconds);
	},
};

/** The experience's places, by the names they have in it. */
export class Places {
	private ids: ReadonlyMap<string, number> | undefined;
	private listening = false;
	/** The players this is teleporting, and how often it has sent each again: only these are retried. */
	private readonly retries = new WeakMap<Player, number>();

	constructor(private readonly services: PlaceServices = roblox) {}

	/**
	 * The ID of the experience's place with this name. Each place has another ID in each experience
	 * it is published to (dev, stable, prod), so look it up rather than write it down. The name is the
	 * one the place has in the experience, set in its settings on the Creator Hub, which must be its
	 * folder's name in projects/ in every one of them. The places are read once, on the first lookup,
	 * which errors when they can't be read.
	 */
	idOf(name: string): number {
		const ids = this.ids ?? this.loadIds();
		this.ids = ids;
		const id = ids.get(name);
		if (id === undefined) {
			const names: string[] = [];
			for (const [placeName] of ids) names.push(`"${placeName}"`);
			names.sort();
			error(
				`No place named "${name}" in this experience; it has ${names.join(", ")}. Name each place in the experience's settings after its folder in projects/.`,
				2,
			);
		}
		return id;
	}

	/**
	 * Sends players to the experience's place with this name, retrying a failed teleport. Returns the
	 * teleport's result, or undefined when every attempt failed; errors like `idOf`. Call it on the server.
	 */
	teleport(players: Player[], name: string, options?: TeleportOptions): TeleportAsyncResult | undefined {
		const placeId = this.idOf(name);
		if (!this.listening) {
			this.listening = true;
			this.services.onTeleportFailed((player, result, message, failedPlaceId, failedOptions) => {
				this.retryFailedTeleport(player, result, message, failedPlaceId, failedOptions);
			});
		}
		for (const player of players) this.retries.set(player, 0);
		return this.teleportTo(placeId, players, options);
	}

	/** Reading the places is a web call, which can fail for a moment: tried as often as a teleport. */
	private loadIds(): ReadonlyMap<string, number> {
		let problem = "";
		for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
			const [ok, result] = pcall(() => this.readIds());
			if (ok) return result;
			problem = tostring(result);
			if (attempt < ATTEMPTS) this.services.wait(RETRY_DELAY);
		}
		error(`Couldn't read the experience's places, ${ATTEMPTS} times: ${problem}`, 3);
	}

	private readIds(): ReadonlyMap<string, number> {
		const found = new Map<string, number>();
		const pages = this.services.gamePlaces();
		for (;;) {
			for (const place of pages.GetCurrentPage()) found.set(place.Name, place.PlaceId);
			if (pages.IsFinished) break;
			pages.AdvanceToNextPageAsync();
		}
		return found;
	}

	private teleportTo(placeId: number, players: Player[], options?: TeleportOptions): TeleportAsyncResult | undefined {
		let problem = "";
		for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
			const [ok, result] = pcall(() => this.services.teleport(placeId, players, options));
			if (ok) return result;
			problem = tostring(result);
			if (attempt < ATTEMPTS) this.services.wait(RETRY_DELAY);
		}
		warn(`Teleport to place ${placeId} failed ${ATTEMPTS} times: ${problem}`);
		return undefined;
	}

	private retryFailedTeleport(
		player: Player,
		result: Enum.TeleportResult,
		message: string,
		placeId: number,
		options?: TeleportOptions,
	) {
		const sent = this.retries.get(player);
		if (sent === undefined) return;
		if (result !== Enum.TeleportResult.Flooded && result !== Enum.TeleportResult.Failure) {
			this.retries.delete(player);
			warn(`Teleport of ${player.Name} failed (${result.Name}): ${message}`);
			return;
		}
		const tries = sent + 1;
		if (tries > ATTEMPTS) {
			this.retries.delete(player);
			warn(`Teleport of ${player.Name} failed ${ATTEMPTS} times: ${message}`);
			return;
		}
		this.retries.set(player, tries);
		this.services.wait(result === Enum.TeleportResult.Flooded ? FLOOD_DELAY : RETRY_DELAY);
		this.teleportTo(placeId, [player], options);
	}
}

/** The game's places, for server code: `places.teleport([player], "game")`. */
export const places = new Places();
