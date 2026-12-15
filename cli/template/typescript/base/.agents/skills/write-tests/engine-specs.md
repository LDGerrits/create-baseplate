# Engine specs

Name the file `<name>.engine.spec.ts`; r-engine skips it. After writing or changing one, run `mise run test:engine` yourself.

This is where what r-engine doesn't emulate is tested, in the real engine. `mise run test` fails when code reaches an engine member r-engine doesn't emulate and names it; `Path:ComputeAsync` is one, and offline its path just comes back `NoPath`. The example builds a floor and a wall far from the origin, where they can't meet the game's own world or its spawn, asks for a path past the wall and checks that it goes around.

The tests run r-engine's physics, as `mise run play` does: test a touch or a fall in an end-to-end test, which runs only offline, and move it here only when it works in Studio but not there. Not in a spec: `mise run test:engine` runs every spec in Roblox too, and Open Cloud's execution session doesn't simulate physics, so a spec that waits on a touch or a fall passes only in Studio.

```ts
import { afterEach, describe, expect, it } from "@rbxts/jest-globals";
import { PathfindingService, Workspace } from "@rbxts/services";

// Away from the origin, where the game's own world and spawn are.
const AWAY = new Vector3(1000, 0, 1000);

describe("PathfindingService, which r-engine doesn't emulate", () => {
	const made = new Array<Instance>();
	const make = (size: Vector3, position: Vector3) => {
		const part = new Instance("Part");
		part.Anchored = true;
		part.Size = size;
		part.Position = AWAY.add(position);
		part.Parent = Workspace;
		made.push(part);
		return part;
	};

	afterEach(() => {
		for (const instance of made) instance.Destroy();
		made.clear();
	});

	it("finds a way around a wall", () => {
		make(new Vector3(100, 1, 100), Vector3.zero);
		make(new Vector3(2, 20, 40), new Vector3(0, 10, 0));

		const path = PathfindingService.CreatePath();
		path.ComputeAsync(AWAY.add(new Vector3(-20, 3, 0)), AWAY.add(new Vector3(20, 3, 0)));

		expect(path.Status).toBe(Enum.PathStatus.Success);
		const around = path.GetWaypoints().some((waypoint) => math.abs(waypoint.Position.Z - AWAY.Z) > 20);
		expect(around).toBe(true);
	});
});
```

jest-roblox uses Roblox Studio when it finds it, and Open Cloud otherwise. From WSL, `mise run test:engine` points it at the newest Windows Studio; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another. Open Cloud needs the `ROBLOX_*` values there. `.baseplate/tooling/packages/starter/node_modules/@isentinel/jest-roblox/README.md` covers both.

r-engine emulates more with each release, and `create-baseplate upgrade` brings the new one. `mise run test --engine-specs` then runs each engine spec offline and says which pass there now, or what each still reaches; when one passes and still tests what it did in Roblox, rename it to `.spec`, so every check runs it.
