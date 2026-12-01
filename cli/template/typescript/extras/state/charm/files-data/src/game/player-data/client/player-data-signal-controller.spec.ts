import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA } from "../shared/player-data";
import { PlayerDataController } from "./player-data-controller";
import { PlayerDataSignalController, playerData } from "./player-data-signal-controller";

describe("PlayerDataSignalController", () => {
	it("puts each copy the server sends into the signal", () => {
		const controller = new PlayerDataController();
		new PlayerDataSignalController(controller).onStart();
		controller.receive({ ...DEFAULT_PLAYER_DATA, coins: 5 });
		expect(playerData()?.coins).toBe(5);
		controller.receive({ ...DEFAULT_PLAYER_DATA, coins: 8 });
		expect(playerData()?.coins).toBe(8);
	});

	it("takes the copy that arrived before it started", () => {
		const controller = new PlayerDataController();
		controller.receive({ ...DEFAULT_PLAYER_DATA, coins: 3 });
		new PlayerDataSignalController(controller).onStart();
		expect(playerData()?.coins).toBe(3);
	});
});
