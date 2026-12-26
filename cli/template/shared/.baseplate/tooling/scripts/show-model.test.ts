import assert from "node:assert/strict";
import test from "node:test";
import { writePng } from "../lib/contact-sheet.ts";
import type { Mesh, Model } from "../lib/glb.ts";
import { bytesOf, cameraIn } from "./show-model.ts";

const sail: Mesh = {
	name: "Sail",
	positions: [
		[0, 0, 0],
		[4, 0, 0],
		[0, 2, 1],
	],
	normals: [
		[0, 0, 1],
		[0, 0, 1],
		[0, 0, 1],
	],
	uvs: [
		[0, 0],
		[1, 0],
		[0, 1],
	],
	colors: [
		[255, 0, 0, 255],
		[0, 255, 0, 255],
		[0, 0, 255, 255],
	],
	triangles: [[0, 1, 2]],
	material: { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } },
};

test("bytesOf points at each mesh, around its own middle and with its front to -Z, and at each picture once", () => {
	const png = writePng({ width: 1, height: 1, pixels: Buffer.from([1, 2, 3]) });
	const model: Model = { meshes: [sail, { ...sail, name: "Flag" }], image: (texture) => texture && png };
	const bytes = bytesOf(model, "ship");
	const start = 4 + bytes.readUInt32LE(0);
	const { name, pictures, parts } = JSON.parse(bytes.toString("utf8", 4, start));
	assert.equal(name, "ship");
	assert.deepEqual(Object.keys(pictures), ["color-0"]);
	const pixel = start + pictures["color-0"].at;
	assert.deepEqual([...bytes.subarray(pixel, pixel + 4)], [1, 2, 3, 255]);

	const [first, second] = parts;
	assert.deepEqual([first.name, second.name], ["Sail", "Flag"]);
	assert.deepEqual([first.vertices, first.triangles, first.surface, first.maps], [3, 1, false, { color: "color-0" }]);
	assert.deepEqual(first.middle, [-2, 1, -0.5]);
	const floats = (vertex: number) =>
		Array.from({ length: 8 }, (_, i) => bytes.readFloatLE(start + second.at + vertex * 36 + i * 4) + 0);
	assert.deepEqual(floats(1), [-2, -1, 0.5, 0, 0, -1, 1, 0]);
	assert.deepEqual([...bytes.subarray(start + second.at + 36 + 32, start + second.at + 72)], [0, 255, 0, 255]);
	assert.equal(start + second.at + 3 * 36 + 12, bytes.length);
	assert.equal(bytes.readUInt32LE(bytes.length - 4), 2);
});

test("cameraIn looks where r-object's camera looked, from as far above the ground as the model stands", () => {
	const { camera_position, look_at_position } = cameraIn([0, 3, -7, -1, 0, 0, 0, 1, 0, 0, 0, -1]);
	assert.deepEqual(camera_position, [0, 1003, -7]);
	assert.deepEqual(look_at_position, [0, 1003, 3]);
});
