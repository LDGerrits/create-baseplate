import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataController } from "./player-data-controller";

describe("PlayerDataController", () => {
	it("has no data before the first copy arrives", () => {
		expect(new PlayerDataController().get()).toBeUndefined();
	});

	it("keeps the latest copy and announces each one", () => {
		const controller = new PlayerDataController();
		const heard: Array<Readonly<PlayerData>> = [];
		controller.changed.Connect((data) => heard.push(data));
		const first = { ...DEFAULT_PLAYER_DATA, coins: 1 };
		const second = { ...DEFAULT_PLAYER_DATA, coins: 2 };
		controller.receive(first);
		controller.receive(second);
		expect(controller.get()).toBe(second);
		expect(heard).toEqual([first, second]);
	});

	it("runs a whenLoaded callback once, when the first copy arrives", () => {
		const controller = new PlayerDataController();
		const heard: Array<Readonly<PlayerData>> = [];
		controller.whenLoaded((data) => heard.push(data));
		expect(heard).toEqual([]);
		controller.receive(DEFAULT_PLAYER_DATA);
		controller.receive({ ...DEFAULT_PLAYER_DATA, coins: 3 });
		expect(heard).toEqual([DEFAULT_PLAYER_DATA]);
	});

	it("runs a whenLoaded callback at once when a copy has arrived", () => {
		const controller = new PlayerDataController();
		controller.receive(DEFAULT_PLAYER_DATA);
		let called = false;
		controller.whenLoaded(() => {
			called = true;
		});
		expect(called).toBe(true);
	});
});
