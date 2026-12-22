import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA, isPlayerData, PLAYER_DATA_COLLECTION } from "./player-data";

const FIRST_SAVE = { coins: 5 };

describe("PlayerData", () => {
	it("loads what the first version saved, through PLAYER_DATA_COLLECTION's migrations", () => {
		let data: unknown = FIRST_SAVE;
		for (const migration of PLAYER_DATA_COLLECTION.migrations ?? []) {
			data = typeIs(migration, "function") ? migration(data) : migration.migrate(data);
		}
		expect(isPlayerData(data)).toBe(true);
	});

	it("accepts a field it doesn't know, which a newer server saved", () => {
		expect(isPlayerData({ ...DEFAULT_PLAYER_DATA, gems: 1 })).toBe(true);
	});
});
