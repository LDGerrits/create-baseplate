# Engine specs

Name the file `<name>.engine.spec.ts`; ree skips it. After writing or changing one, run `mise run test:engine` yourself.

This is where `Touched` and the death of a Humanoid that isn't a player's character are tested, in the real engine, which runs physics and every Humanoid. A spec drops an unanchored part onto a brick to fire `Touched` and sets a rig's `Health` to 0 to fire `Died`, then waits for the event on the engine's own clock. To test a service's own `Touched` handler, hand the brick to the service instead of connecting it in the spec, and check what the service did. Open Cloud's execution session doesn't simulate physics, so these specs need Studio; without it they time out.

```ts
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
```

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `.baseplate/tooling/packages/starter/node_modules/@isentinel/jest-roblox/README.md` covers both.
