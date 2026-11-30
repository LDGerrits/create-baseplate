import type DataStoreServiceMock from "@rbxts/lapis-mockdatastore";

/**
 * Saves `saved` in the mock store for `userId`, as an earlier version of the game would have left it,
 * for a spec of a migration or of a field added since: load it from a collection of the same name
 * (`PlayerDataService.withCollection(collection)`) and read what the migrations made of it. Lapis
 * wraps a document with the migration version it was saved at, `migrationVersion` (0 before any
 * migration existed, as for data from before a field).
 */
export function seedPlayerData(
	store: DataStoreServiceMock,
	collection: string,
	userId: number,
	saved: object,
	migrationVersion = 0,
) {
	const document = { data: saved, migrationVersion, lastCompatibleVersion: migrationVersion };
	// The mock's types name it a DataStoreService, and make UpdateAsync's callback return a LuaTuple
	// where a plain value is what it takes.
	const dataStore = (store as unknown as DataStoreService).GetDataStore(collection);
	dataStore.UpdateAsync(`Player_${userId}`, (() => document) as never);
}
