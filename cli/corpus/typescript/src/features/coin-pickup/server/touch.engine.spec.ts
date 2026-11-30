import { afterEach, describe, expect, it } from "@rbxts/jest-globals";
import { Players, Workspace } from "@rbxts/services";

describe("Touched and Died, which only the real engine fires", () => {
	const made = new Array<Instance>();
	const make = <T extends Instance>(instance: T): T => {
		made.push(instance);
		instance.Parent = Workspace;
		return instance;
	};

	// Waits for `done` to hold, for at most `seconds` of the engine's own time.
	const waitUntil = (done: () => boolean, seconds: number) => {
		const deadline = os.clock() + seconds;
		while (!done() && os.clock() < deadline) task.wait();
		return done();
	};

	afterEach(() => {
		for (const instance of made) instance.Destroy();
		made.clear();
	});

	it("sees a part land on it", () => {
		const brick = make(new Instance("Part"));
		brick.Anchored = true;
		brick.Size = new Vector3(10, 1, 10);
		brick.Position = Vector3.zero;

		let touchedBy: BasePart | undefined;
		brick.Touched.Connect((other) => {
			touchedBy = other;
		});

		// Physics runs in the engine: an unanchored part dropped onto it fires Touched.
		const falling = make(new Instance("Part"));
		falling.Position = new Vector3(0, 5, 0);

		expect(waitUntil(() => touchedBy !== undefined, 5)).toBe(true);
		expect(touchedBy).toBe(falling);
	});

	it("kills a humanoid whose health reaches zero", () => {
		const rig = make(
			Players.CreateHumanoidModelFromDescriptionAsync(new Instance("HumanoidDescription"), Enum.HumanoidRigType.R15),
		);
		const humanoid = rig.FindFirstChildOfClass("Humanoid") as Humanoid;
		let died = false;
		humanoid.Died.Connect(() => {
			died = true;
		});

		humanoid.Health = 0;

		expect(waitUntil(() => died, 5)).toBe(true);
	});
});
