import { type Collection, createCollection, setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import type { PlayerDataStorage } from "./player-data-storage";
import { DEFAULT_SAVED_PLAYER_DATA, type SavedPlayerData } from "./saved-player-data";

if (RunService.IsStudio()) setConfig({ dataStoreService: new DataStoreServiceMock() });

const validate = t.strictInterface({ coins: t.number, lastDailyBonus: t.number, purchaseIds: t.array(t.string) });

// Lapis allows one collection per name, so each is made once, on first use.
const collections = new Map<string, Collection<SavedPlayerData>>();

function collectionNamed(name: string) {
	const existing = collections.get(name);
	if (existing !== undefined) return existing;
	const collection = createCollection<SavedPlayerData>(name, {
		defaultData: DEFAULT_SAVED_PLAYER_DATA,
		validate,
		// Data saved before a field existed gets it here: add one migration per change, after the others, and never edit one that shipped.
		migrations: [
			(data: Pick<SavedPlayerData, "coins">) => ({ ...data, purchaseIds: [] as string[] }),
			(data: Omit<SavedPlayerData, "lastDailyBonus">) => ({ ...data, lastDailyBonus: 0 }),
		],
	});
	collections.set(name, collection);
	return collection;
}

/** Players' data in Lapis, in the collection `name`: the game's, or a spec's own. */
export function gameStorage(name = "PlayerData"): PlayerDataStorage {
	const collection = collectionNamed(name);
	// The service calls these as methods, so they're written as methods, not arrow functions.
	return {
		open(userId) {
			const [loaded, document] = collection.load(`Player_${userId}`, [userId]).await();
			if (!loaded) {
				warn(`Player ${userId}'s data didn't load: ${tostring(document)}`);
				return undefined;
			}
			return {
				read() {
					return document.read();
				},
				write(data) {
					document.write(data);
				},
				save(holds) {
					const [saved, reason] = document.save().await();
					if (!saved) warn(`Player ${userId}'s data didn't save: ${tostring(reason)}`);
					return saved && holds(document.read());
				},
				close() {
					document.close().catch(warn);
				},
			};
		},
	};
}
