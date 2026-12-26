import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { writePng } from "./contact-sheet.ts";
import { boxOf, meshFile, openEdges, problemsOf, readGlb, writeModel } from "./glb.ts";

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1, (i >> 1) & 1, i >> 2]);
const FACES = [
	[0, 2, 3, 1],
	[4, 5, 7, 6],
	[0, 1, 5, 4],
	[2, 6, 7, 3],
	[0, 4, 6, 2],
	[1, 3, 7, 5],
];
const CUBE = FACES.flatMap(([a = 0, b = 0, c = 0, d = 0]) => [a, b, c, a, c, d]);

interface Options {
	order?: number[];
	colors?: number[];
	material?: object;
	node?: object;
	texture?: Buffer;
}

/** A cube of one stud as a .glb, with what the test adds. */
function glb({ order = CUBE, colors, material, node, texture }: Options = {}): Buffer {
	const floats = (values: number[]) => Buffer.from(Float32Array.from(values).buffer);
	const chunks = [
		floats(CORNERS.flat()),
		Buffer.from(Uint32Array.from(order).buffer),
		floats(colors ?? CORNERS.flat()),
		texture ?? Buffer.alloc(0),
	];
	let from = 0;
	const bufferViews = chunks.map((chunk) => {
		const view = { buffer: 0, byteOffset: from, byteLength: chunk.length };
		from += Math.ceil(chunk.length / 4) * 4;
		return view;
	});
	const bin = Buffer.alloc(from);
	for (const [i, chunk] of chunks.entries()) chunk.copy(bin, bufferViews[i]?.byteOffset);
	const attributes = { POSITION: 0, ...(colors === undefined ? {} : { COLOR_0: 2 }) };
	const json = Buffer.from(
		JSON.stringify({
			scenes: [{ nodes: [0] }],
			nodes: [{ name: "Cube", mesh: 0, ...node }],
			meshes: [{ primitives: [{ attributes, indices: 1, material: 0 }] }],
			materials: [material ?? {}],
			textures: [{ source: 0 }],
			images: [{ bufferView: 3 }],
			accessors: [
				{ bufferView: 0, componentType: 5126, count: 8, type: "VEC3" },
				{ bufferView: 1, componentType: 5125, count: order.length, type: "SCALAR" },
				{ bufferView: 2, componentType: 5126, count: 8, type: "VEC3" },
			],
			bufferViews,
		}),
	);
	const text = Buffer.concat([json, Buffer.from(" ".repeat((4 - (json.length % 4)) % 4))]);
	const header = Buffer.alloc(20);
	header.write("glTF", 0, "latin1");
	header.writeUInt32LE(2, 4);
	header.writeUInt32LE(28 + text.length + bin.length, 8);
	header.writeUInt32LE(text.length, 12);
	header.write("JSON", 16, "latin1");
	const second = Buffer.alloc(8);
	second.writeUInt32LE(bin.length, 0);
	second.write("BIN", 4, "latin1");
	return Buffer.concat([header, text, second, bin]);
}

const picture = (size: number) => writePng({ width: size, height: size, pixels: Buffer.alloc(size * size * 3, 200) });
const mapped = {
	pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 0 } },
	normalTexture: { index: 0 },
};

test("a mesh is read where its node puts it", () => {
	const { meshes } = readGlb(glb({ node: { translation: [10, 0, 0], scale: [2, 3, 1], rotation: [0, 1, 0, 0] } }));
	const { low, high } = boxOf(meshes);
	assert.deepEqual(low.map(Math.round), [8, 0, -1]);
	assert.deepEqual(high.map(Math.round), [10, 3, 0]);
	assert.equal(meshes[0]?.triangles.length, 12);
});

test("a good model has no problems, and a hole or a face turned around is one", () => {
	assert.deepEqual(problemsOf(readGlb(glb())), []);
	const [hole] = readGlb(glb({ order: CUBE.slice(3) })).meshes;
	assert.equal(hole && openEdges(hole), 3);
	assert.match(problemsOf(readGlb(glb({ order: CUBE.slice(3) }))).join(), /^Cube \(3 edges\): .*Close the shape/);
	const around = [...CUBE.slice(0, 3).reverse(), ...CUBE.slice(3)];
	assert.match(problemsOf(readGlb(glb({ order: around }))).join(), /Close the shape/);
	assert.match(problemsOf(readGlb(glb({ order: CUBE.toReversed() }))).join(), /^Cube: every face is turned inwards/);
});

test("what Roblox refuses or leaves out is named", () => {
	const many = Array.from({ length: 1700 }, () => CUBE).flat();
	assert.match(problemsOf(readGlb(glb({ order: many }))).join(), /Cube \(20400 triangles\): Roblox takes 20000/);
	const colors = CORNERS.flat();
	assert.deepEqual(problemsOf(readGlb(glb({ colors }))), []);
	assert.match(
		problemsOf(readGlb(glb({ colors, material: mapped, texture: picture(8) }))).join(),
		/ignores vertex colours/,
	);
	const plain = { pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } };
	assert.match(problemsOf(readGlb(glb({ material: plain }))).join(), /material's plain colour/);
	assert.match(problemsOf(readGlb(glb({ material: mapped, texture: picture(1025) }))).join(), /^1025 x 1025: /);
});

test("a file it can't read is refused with what to do", () => {
	assert.throws(() => readGlb(Buffer.from("solid cube, as text")), /this is no \.glb/);
	const jpeg = readGlb(glb({ material: mapped, texture: Buffer.from("\xff\xd8\xff\xe0 a jpeg", "latin1") }));
	assert.throws(() => problemsOf(jpeg), /export it with PNG textures/);
});

test("the mesh file holds every vertex and triangle", () => {
	const [cube] = readGlb(glb()).meshes;
	assert.ok(cube);
	const file = meshFile(cube, [0.5, 0.5, 0.5]);
	assert.equal(file.toString("latin1", 0, 13), "version 2.00\n");
	assert.equal(file.length, 13 + 12 + 8 * 40 + 12 * 12);
	assert.equal(file.readFloatLE(25), -0.5);
});

test("the model for r-object faces Roblox's front, and has its maps only with a normal or metal map", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "glb-"));
	try {
		const place = { node: { translation: [0, 0, 4] } };
		const rough = fs.readFileSync(
			writeModel(readGlb(glb({ ...place, material: mapped, texture: picture(4) })), dir),
			"utf8",
		);
		assert.match(rough, /<Z>-4\.5<\/Z>/);
		assert.match(rough, /<Item class="SurfaceAppearance">.*ColorMap.*NormalMap.*RoughnessMap.*MetalnessMap/);
		assert.doesNotMatch(rough, /TextureID/);
		const color = { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } };
		const plain = fs.readFileSync(writeModel(readGlb(glb({ material: color, texture: picture(4) })), dir), "utf8");
		assert.match(plain, /<Content name="TextureID"><url>file:/);
		assert.doesNotMatch(plain, /SurfaceAppearance/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
