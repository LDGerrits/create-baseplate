import { afterEach, describe, expect, it, jest } from "@rbxts/jest-globals";
import { RunService, Workspace } from "@rbxts/services";
import { type CoinsService } from "../../../game/coins/server/coins-service";
import { CoinPickupService, PICKUP_COINS } from "./coin-pickup-service";

// Touching needs physics, which an Open Cloud execution session (CI's engine job) doesn't run; there it skips.
const whileSimulating = RunService.IsRunning() ? describe : describe.skip;

whileSimulating("CoinPickupService touch", () => {
	const made = new Array<Instance>();

	afterEach(() => {
		for (const instance of made) instance.Destroy();
		made.clear();
	});

	it("collects when a character's part runs into the coin", () => {
		let earned = 0;
		const coins = {
			earn(_: Player, amount: number) {
				earned += amount;
				return true;
			},
		} as unknown as CoinsService;
		const service = new CoinPickupService(coins);
		// No player joins a test run, so say who the character belongs to.
		jest.spyOn(service, "playerOf").mockReturnValue(new Instance("Folder") as unknown as Player);

		const coin = new Instance("Part");
		coin.Anchored = true;
		coin.CanCollide = false;
		coin.Position = new Vector3(0, 100, 0);
		coin.Parent = Workspace;
		service.watch(coin);

		const character = new Instance("Model");
		new Instance("Humanoid").Parent = character;
		const body = new Instance("Part");
		body.Name = "HumanoidRootPart";
		body.Position = new Vector3(0, 104, 0);
		body.Parent = character;
		character.Parent = Workspace;
		made.push(coin, character);

		const deadline = os.clock() + 5;
		while (earned === 0 && os.clock() < deadline) task.wait();

		expect(earned).toBe(PICKUP_COINS);
	});
});
