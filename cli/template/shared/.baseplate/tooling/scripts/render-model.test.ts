import assert from "node:assert/strict";
import test from "node:test";
import type { Mesh, Model } from "../lib/glb.ts";
import { reportOf } from "./render-model.ts";

const triangle: Mesh = {
	name: "Sail",
	positions: [
		[0, 0, 0],
		[4, 0, 0],
		[0, 2, 1],
	],
	normals: [],
	uvs: [],
	colors: undefined,
	triangles: [[0, 1, 2]],
	material: {},
};

test("reportOf gives the size, each mesh's triangles and what to fix", () => {
	const model: Model = { meshes: [triangle], image: () => undefined };
	const lines = reportOf(model).split("\n");
	assert.match(lines[0] ?? "", /^4\.00 studs wide, 2\.00 high, 1\.00 deep/);
	assert.equal(lines[1], "  Sail: 1 triangles");
	assert.equal(lines[2], "To fix before it's uploaded:");
	assert.match(lines[3] ?? "", /^ {2}Sail \(3 edges\)/);
});
