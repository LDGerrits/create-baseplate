import assert from "node:assert/strict";
import { test } from "node:test";
import { importEdges, layerZones } from "./layer-edges.ts";

test("finds imports by relative specifier, whatever their form", () => {
	const sources = new Map([
		[
			"src/features/a/server/x.ts",
			`import { B } from "../../b/server/b";
import type { C } from "../../c/shared/c";
import "../../d/server/d";
export * from "../../e/shared/e";
import("../../f/server/f");
import { Players } from "@rbxts/services";
// import "../../g/server/g";
`,
		],
		...["b/server/b", "c/shared/c", "d/server/d", "e/shared/e", "f/server/f", "g/server/g"].map(
			(name) => [`src/features/${name}.ts`, ""] as [string, string],
		),
	]);
	const imported = importEdges(sources).map(([, to]) => to.replace("src/features/", "").replace(".ts", ""));
	assert.deepEqual(imported, ["b/server/b", "c/shared/c", "d/server/d", "e/shared/e", "f/server/f"]);
});

test("zones anchor each layer to its source root and stop at the places", () => {
	const zones = layerZones(["src"]);
	const down = zones.find((zone) => zone.target === "./src/game/**" && zone.from === "./src/features/**");
	assert.match(down?.message ?? "", /game\/ never knows a feature/);
	assert.ok(zones.find((zone) => zone.target === "./src/platform/**" && zone.from === "./src/game/**"));
	assert.ok(!zones.some((zone) => zone.target === "./src/app/**"));
	assert.ok(zones.every((zone) => zone.target.startsWith("./src/") && zone.from.startsWith("./src/")));

	const multi = layerZones(["projects/common/src", "projects/lobby/src"], ["lobby", "game"]);
	assert.ok(multi.some((zone) => zone.target === "./projects/common/**" && zone.from === "./projects/lobby/**"));
	assert.ok(multi.some((zone) => zone.target === "./projects/lobby/**" && zone.from === "./projects/game/**"));
	assert.ok(
		multi.some(
			(zone) => zone.target === "./projects/common/src/game/**" && zone.from === "./projects/lobby/src/features/**",
		),
	);
});

test("in the Rojo layout, the layer zones hold between the side folders", () => {
	const zones = layerZones(["src/server", "src/client", "src/shared"]);
	assert.ok(zones.some((zone) => zone.target === "./src/shared/platform/**" && zone.from === "./src/server/game/**"));
});
