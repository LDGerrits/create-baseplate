import { beforeEach, describe, expect, it } from "@rbxts/jest-globals";
import { type FailedTeleport, Places } from "./places";

interface Place {
	Name: string;
	PlaceId: number;
}

/** Pages that return these lists one after another, as GetGamePlacesAsync does. */
function pagesOf(lists: Place[][]): Pages<Place> {
	let index = 0;
	const pages = {
		IsFinished: lists.size() <= 1,
		GetCurrentPage: () => lists[index] ?? [],
		AdvanceToNextPageAsync: () => {
			index += 1;
			pages.IsFinished = index >= lists.size() - 1;
		},
	};
	return pages as unknown as Pages<Place>; // a Pages can't be made in a spec
}

const fakePlayer = (name: string) => ({ Name: name }) as unknown as Player; // a Player can't be made in a spec

describe("Places", () => {
	let places: Places;
	let reads: number;
	let teleports: { placeId: number; players: Player[] }[];
	let failures: number;
	let readFailures: number;
	let onFailed: FailedTeleport | undefined;
	let waits: number[];

	beforeEach(() => {
		reads = 0;
		teleports = [];
		failures = 0;
		readFailures = 0;
		onFailed = undefined;
		waits = [];
		places = new Places({
			gamePlaces: () => {
				if (readFailures > 0) {
					readFailures -= 1;
					error("HTTP 500");
				}
				reads += 1;
				return pagesOf([[{ Name: "lobby", PlaceId: 101 }], [{ Name: "game", PlaceId: 102 }]]);
			},
			teleport: (placeId, players) => {
				if (failures > 0) {
					failures -= 1;
					error("HTTP 503");
				}
				teleports.push({ placeId, players });
				return {} as TeleportAsyncResult; // a TeleportAsyncResult can't be made in a spec
			},
			onTeleportFailed: (handler) => {
				onFailed = handler;
			},
			wait: (seconds) => {
				waits.push(seconds);
			},
		});
	});

	const failed = (player: Player, result: Enum.TeleportResult) => {
		if (onFailed === undefined) error("Places never listened for failed teleports");
		onFailed(player, result, "failed", 102);
	};

	it("looks a place's ID up by name on every page, reading the places once", () => {
		expect(places.idOf("lobby")).toBe(101);
		expect(places.idOf("game")).toBe(102);
		expect(reads).toBe(1);
	});

	it("names the experience's places when it has none of that name", () => {
		expect(() => places.idOf("arena")).toThrow('No place named "arena" in this experience; it has "game", "lobby"');
	});

	it("teleports players to the place of that name", () => {
		const player = fakePlayer("ana");
		expect(places.teleport([player], "game")).toBeDefined();
		expect(teleports).toEqual([{ placeId: 102, players: [player] }]);
	});

	it("retries a teleport that fails, a second apart", () => {
		failures = 2;
		expect(places.teleport([fakePlayer("ana")], "game")).toBeDefined();
		expect(teleports.size()).toBe(1);
		expect(waits).toEqual([1, 1]);
	});

	it("gives up after five failed attempts", () => {
		failures = 10;
		expect(places.teleport([fakePlayer("ana")], "game")).toBeUndefined();
		expect(teleports.size()).toBe(0);
		expect(failures).toBe(5);
	});

	it("sends a player again when a teleport fails after it started, waiting longer when flooded", () => {
		const player = fakePlayer("ana");
		places.teleport([player], "game");
		failed(player, Enum.TeleportResult.Flooded);
		failed(player, Enum.TeleportResult.Failure);
		expect(waits).toEqual([15, 1]);
		expect(teleports.size()).toBe(3);
		expect(teleports[2]).toEqual({ placeId: 102, players: [player] });
	});

	it("doesn't send a player again when the teleport can't succeed, or has failed five times", () => {
		const player = fakePlayer("ana");
		places.teleport([player], "game");
		failed(player, Enum.TeleportResult.Unauthorized);
		expect(teleports.size()).toBe(1);
		places.teleport([player], "game");
		for (let index = 0; index < 6; index++) failed(player, Enum.TeleportResult.Failure);
		expect(teleports.size()).toBe(7);
	});

	it("leaves alone a teleport it didn't start", () => {
		places.teleport([fakePlayer("ana")], "game");
		failed(fakePlayer("bo"), Enum.TeleportResult.Failure);
		expect(teleports.size()).toBe(1);
		expect(waits).toEqual([]);
	});

	it("reads the places again when reading them fails", () => {
		readFailures = 2;
		expect(places.idOf("lobby")).toBe(101);
		expect(waits).toEqual([1, 1]);
	});

	it("fails a lookup when the places can't be read five times", () => {
		readFailures = 10;
		expect(() => places.idOf("lobby")).toThrow("Couldn't read the experience's places");
		expect(readFailures).toBe(5);
	});
});
