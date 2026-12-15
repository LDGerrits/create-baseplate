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
