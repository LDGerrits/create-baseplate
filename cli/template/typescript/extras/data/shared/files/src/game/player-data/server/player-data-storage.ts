import type { SavedPlayerData } from "./saved-player-data";

/** Where players' data is saved: the storage library's store, or memory in specs. */
export interface PlayerDataStorage {
	/**
	 * Opens the player's saved data on this server, yielding until it has loaded: undefined when it
	 * can't, or once `cancelled` turns true. `onLost` runs if another server takes the data over.
	 */
	open(userId: number, cancelled: () => boolean, onLost: () => void): OpenPlayerData | undefined;
}

/** One player's saved data, open on this server until `close`. */
export interface OpenPlayerData {
	read(): Readonly<SavedPlayerData>;
	write(data: SavedPlayerData): void;
	/** Saves now, and yields until a save that `holds` accepts has completed: false when one fails or the data is lost first. */
	save(holds: (saved: Readonly<SavedPlayerData>) => boolean): boolean;
	/** Saves it a last time and lets it go, when the player leaves. */
	close(): void;
}
