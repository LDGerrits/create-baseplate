import { AssetService, TeleportService } from "@rbxts/services";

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

export class Places {
	private ids: ReadonlyMap<string, number> | undefined;
	private listening = false;
	private readonly retries = new WeakMap<Player, number>();

	constructor(private readonly services: PlaceServices = roblox) {}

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

export const places = new Places();
