import { describe, expect, it } from "@rbxts/jest-globals";
import { type GamePassService } from "../../../game/purchases/server/game-pass-service";
import { SPEED_PASS_ID, SpeedPassService } from "./speed-pass-service";

describe("SpeedPassService", () => {
	it("makes an owner of the speed pass a fast runner", () => {
		const registered = new Map<number, (player: Player) => void>();
		const gamePasses = {
			register(passId: number, onOwned: (player: Player) => void) {
				registered.set(passId, onOwned);
			},
		} as unknown as GamePassService;
		new SpeedPassService(gamePasses).onStart();
		const owner = new Instance("Folder") as unknown as Player;

		registered.get(SPEED_PASS_ID)?.(owner);

		expect(owner.GetAttribute("FastRunner")).toBe(true);
	});
});
