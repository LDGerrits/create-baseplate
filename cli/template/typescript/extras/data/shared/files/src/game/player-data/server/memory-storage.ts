import type { OpenPlayerData, PlayerDataStorage } from "./player-data-storage";
import { DEFAULT_SAVED_PLAYER_DATA, type SavedPlayerData } from "./saved-player-data";

/**
 * Players' data kept in memory, for specs: what each player last saved, and switches that make
 * loading or saving fail. Each spec makes its own.
 */
export class MemoryStorage implements PlayerDataStorage {
	/** What each player's data last saved, by user ID. */
	readonly saved = new Map<number, Readonly<SavedPlayerData>>();
	failLoads = false;
	failSaves = false;
	private readonly lost = new Map<number, () => void>();

	open(userId: number, _cancelled: () => boolean, onLost: () => void): OpenPlayerData | undefined {
		if (this.failLoads) return undefined;
		this.lost.set(userId, onLost);
		let data = this.saved.get(userId) ?? DEFAULT_SAVED_PLAYER_DATA;
		const store = (holds: (saved: Readonly<SavedPlayerData>) => boolean) => {
			if (this.failSaves) return false;
			this.saved.set(userId, data);
			return holds(data);
		};
		const release = () => {
			this.lost.delete(userId);
			store(() => true);
		};
		// The service calls these as methods, so they're written as methods, not arrow functions.
		return {
			read() {
				return data;
			},
			write(changed) {
				data = changed;
			},
			save(holds) {
				return store(holds);
			},
			close() {
				release();
			},
		};
	}

	/** Takes a player's data over, as another server would, which loses it here. */
	takeOver(userId: number) {
		const onLost = this.lost.get(userId);
		this.lost.delete(userId);
		onLost?.();
	}
}
