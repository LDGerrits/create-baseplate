// A .glb read as Roblox's importer reads it: each primitive a mesh, with its textures and what Roblox would
// drop or refuse. Also written as a local Roblox model, so that r-object can draw it before anything is uploaded.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { type Picture, readPng, writePng } from "./contact-sheet.ts";

const MOST_TRIANGLES = 20_000;
const MOST_PIXELS = 1024;
const SIZES: Record<number, { bytes: number; most: number }> = {
	5121: { bytes: 1, most: 255 },
	5123: { bytes: 2, most: 65_535 },
	5125: { bytes: 4, most: 1 },
	5126: { bytes: 4, most: 1 },
};
const PARTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

type Matrix = number[];
type Vector = [number, number, number];

interface Texture {
	index: number;
}
interface Material {
	name?: string;
	pbrMetallicRoughness?: {
		baseColorFactor?: number[];
		baseColorTexture?: Texture;
		metallicFactor?: number;
		roughnessFactor?: number;
		metallicRoughnessTexture?: Texture;
	};
	normalTexture?: Texture;
}
interface Gltf {
	scene?: number;
	scenes?: { nodes?: number[] }[];
	nodes?: {
		name?: string;
		mesh?: number;
		children?: number[];
		matrix?: number[];
		translation?: number[];
		rotation?: number[];
		scale?: number[];
	}[];
	meshes?: {
		name?: string;
		primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[];
	}[];
	accessors?: {
		bufferView?: number;
		byteOffset?: number;
		componentType: number;
		count: number;
		type: string;
		normalized?: boolean;
	}[];
	bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[];
	materials?: Material[];
	textures?: { source?: number }[];
	images?: { bufferView?: number; mimeType?: string; uri?: string }[];
	extensionsRequired?: string[];
}

export interface Mesh {
	name: string;
	/** Three numbers a vertex, in the model's own space. */
	positions: Vector[];
	normals: Vector[];
	uvs: [number, number][];
	/** Red, green, blue and alpha, 0 to 255; nothing when the mesh has no vertex colours. */
	colors: number[][] | undefined;
	triangles: Vector[];
	material: Material;
}

export interface Model {
	meshes: Mesh[];
	image: (texture: Texture | undefined) => Buffer | undefined;
}

const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Column by column, as glTF writes them. */
const times = (a: Matrix, b: Matrix): Matrix =>
	IDENTITY.map((_, at) => {
		const [row, column] = [at % 4, at - (at % 4)];
		return [0, 1, 2, 3].reduce((sum, i) => sum + (a[i * 4 + row] ?? 0) * (b[column + i] ?? 0), 0);
	});

function matrixOf(node: NonNullable<Gltf["nodes"]>[number]): Matrix {
	if (node.matrix !== undefined) return node.matrix;
	const [x = 0, y = 0, z = 0, w = 1] = node.rotation ?? [];
	const [sx = 1, sy = 1, sz = 1] = node.scale ?? [];
	const [tx = 0, ty = 0, tz = 0] = node.translation ?? [];
	return [
		...[(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0],
		...[2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0],
		...[2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0],
		...[tx, ty, tz, 1],
	];
}

const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vector, b: Vector): Vector => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vector): Vector => {
	const length = Math.hypot(...a) || 1;
	return [a[0] / length, a[1] / length, a[2] / length];
};

const moved = (by: Matrix, [x, y, z]: Vector, w: 0 | 1): Vector => {
	const at = (row: number) =>
		(by[row] ?? 0) * x + (by[row + 4] ?? 0) * y + (by[row + 8] ?? 0) * z + (by[row + 12] ?? 0) * w;
	return [at(0), at(1), at(2)];
};

/** Turns a normal as its surface turns, also when the node is stretched. */
const turned = (by: Matrix, normal: Vector): Vector => {
	const column = (at: number): Vector => [by[at] ?? 0, by[at + 1] ?? 0, by[at + 2] ?? 0];
	const [a, b, c] = [column(0), column(4), column(8)];
	const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
	const sign = Math.sign(dot(a, bc)) || 1;
	const along = (row: 0 | 1 | 2) => sign * (bc[row] * normal[0] + ca[row] * normal[1] + ab[row] * normal[2]);
	return unit([along(0), along(1), along(2)]);
};

export function readGlb(file: Buffer): Model {
	if (file.toString("latin1", 0, 4) !== "glTF") throw new Error("this is no .glb: export it as binary glTF");
	const jsonLength = file.readUInt32LE(12);
	const gltf = JSON.parse(file.toString("utf8", 20, 20 + jsonLength)) as Gltf;
	const bin = file.subarray(20 + jsonLength + 8);
	const compressed = gltf.extensionsRequired?.filter((name) => /draco|meshopt|basisu|quantization/i.test(name)) ?? [];
	if (compressed.length > 0) throw new Error(`it needs ${compressed.join(", ")}: export it without compression`);

	const view = (index: number) => {
		const { byteOffset = 0, byteLength } = gltf.bufferViews?.[index] ?? { byteLength: 0 };
		return bin.subarray(byteOffset, byteOffset + byteLength);
	};
	const read = (index: number | undefined): number[][] | undefined => {
		const accessor = index === undefined ? undefined : gltf.accessors?.[index];
		if (accessor === undefined) return undefined;
		const size = SIZES[accessor.componentType];
		if (accessor.bufferView === undefined || size === undefined)
			throw new Error("it has a kind of data this can't read");
		const from = view(accessor.bufferView);
		const parts = PARTS[accessor.type] ?? 1;
		const stride = gltf.bufferViews?.[accessor.bufferView]?.byteStride ?? parts * size.bytes;
		return Array.from({ length: accessor.count }, (_, row) =>
			Array.from({ length: parts }, (_, part) => {
				const at = (accessor.byteOffset ?? 0) + row * stride + part * size.bytes;
				if (accessor.componentType === 5126) return from.readFloatLE(at);
				return from.readUIntLE(at, size.bytes) / (accessor.normalized === true ? size.most : 1);
			}),
		);
	};

	const meshes: Mesh[] = [];
	const visit = (index: number, above: Matrix) => {
		const node = gltf.nodes?.[index];
		if (node === undefined) return;
		const at = times(above, matrixOf(node));
		const mesh = node.mesh === undefined ? undefined : gltf.meshes?.[node.mesh];
		for (const [part, primitive] of (mesh?.primitives ?? []).entries()) {
			const named = node.name ?? mesh?.name ?? `mesh ${index}`;
			const name = mesh?.primitives.length === 1 ? named : `${named} ${part + 1}`;
			if ((primitive.mode ?? 4) !== 4) throw new Error(`${name} holds lines or strips, not triangles`);
			const positions = (read(primitive.attributes.POSITION) ?? []).map((one) => moved(at, one as Vector, 1));
			const order = read(primitive.indices)?.map(([one = 0]) => one) ?? positions.map((_, vertex) => vertex);
			const triangles = Array.from(
				{ length: Math.floor(order.length / 3) },
				(_, i) => order.slice(i * 3, i * 3 + 3) as Vector,
			);
			const uvs = (read(primitive.attributes.TEXCOORD_0) ?? positions.map(() => [0, 0])) as [number, number][];
			const colors = read(primitive.attributes.COLOR_0)?.map((color) =>
				// glTF's vertex colours are linear, Roblox's are as they are seen.
				[...color, 1].slice(0, 4).map((value, channel) => Math.round((channel === 3 ? value : seen(value)) * 255)),
			);
			const given = read(primitive.attributes.NORMAL)?.map((one) => turned(at, one as Vector));
			const material = gltf.materials?.[primitive.material ?? -1] ?? {};
			const normals = given ?? flatNormals(positions, triangles);
			meshes.push({ name, positions, normals, uvs, colors, triangles, material });
		}
		for (const child of node.children ?? []) visit(child, at);
	};
	for (const root of gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? []) visit(root, IDENTITY);
	if (meshes.length === 0) throw new Error("it holds no mesh");

	const image = (texture: Texture | undefined) => {
		const source = texture === undefined ? undefined : gltf.images?.[gltf.textures?.[texture.index]?.source ?? -1];
		if (source === undefined) return undefined;
		if (source.bufferView === undefined) throw new Error("a texture is a file of its own: export it inside the .glb");
		const bytes = view(source.bufferView);
		if (bytes.toString("latin1", 1, 4) !== "PNG") throw new Error("a texture is no PNG: export it with PNG textures");
		return bytes;
	};
	return { meshes, image };
}

const seen = (linear: number) => {
	const value = Math.min(1, Math.max(0, linear));
	return value <= 0.003_130_8 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
};

function flatNormals(positions: Vector[], triangles: Vector[]): Vector[] {
	const sums = positions.map((): Vector => [0, 0, 0]);
	for (const corners of triangles) {
		const [a, b, c] = corners.map((corner) => positions[corner] ?? [0, 0, 0]) as [Vector, Vector, Vector];
		const normal = cross(minus(b, a), minus(c, a));
		for (const corner of corners) {
			const sum = sums[corner] ?? [0, 0, 0];
			sums[corner] = [sum[0] + normal[0], sum[1] + normal[1], sum[2] + normal[2]];
		}
	}
	return sums.map(unit);
}

export function boxOf(meshes: Mesh[]): { low: Vector; high: Vector } {
	const low: Vector = [Infinity, Infinity, Infinity];
	const high: Vector = [-Infinity, -Infinity, -Infinity];
	for (const { positions } of meshes) {
		for (const position of positions) {
			for (const axis of [0, 1, 2] as const) {
				low[axis] = Math.min(low[axis], position[axis]);
				high[axis] = Math.max(high[axis], position[axis]);
			}
		}
	}
	return { low, high };
}

/** Edges that don't have one triangle on each side, facing the same way: a hole, or a face turned inside out. */
export function openEdges({ positions, triangles }: Mesh): number {
	const { low, high } = boxOf([{ positions } as Mesh]);
	const step = Math.max(...minus(high, low)) / 1e5 || 1;
	const places = positions.map((position) => position.map((value) => Math.round(value / step)).join());
	const edges = new Map<string, number>();
	for (const corners of triangles) {
		const at = corners.map((corner) => places[corner] ?? "");
		if (new Set(at).size < 3) continue;
		for (const [i, from] of at.entries()) {
			const to = at[(i + 1) % 3] ?? "";
			const [edge, way] = from < to ? [`${from} ${to}`, 1] : [`${to} ${from}`, -1];
			edges.set(edge, (edges.get(edge) ?? 0) + way);
		}
	}
	return [...edges.values()].filter((sum) => sum !== 0).length;
}

/** Whether a closed mesh has all its faces turned inwards: the volume its triangles span is then negative. */
export const insideOut = ({ positions, triangles }: Mesh) =>
	triangles.reduce((sum, corners) => {
		const [a, b, c] = corners.map((corner) => positions[corner] ?? [0, 0, 0]) as [Vector, Vector, Vector];
		return sum + dot(a, cross(b, c));
	}, 0) < 0;

/** Whether Roblox gives the mesh a SurfaceAppearance, whose colour map hides vertex colours. */
const hasMaps = ({ pbrMetallicRoughness: pbr, normalTexture }: Material) =>
	normalTexture !== undefined || pbr?.metallicRoughnessTexture !== undefined;

const pngSize = (image: Buffer) => [image.readUInt32BE(16), image.readUInt32BE(20)];

/** What Roblox would refuse, drop or draw differently from the program that made the file. */
export function problemsOf({ meshes, image }: Model): string[] {
	const problems: string[] = [];
	const report = (found: string[], why: string) => {
		if (found.length > 0) problems.push(`${found.join(", ")}: ${why}`);
	};
	const names = (of: (mesh: Mesh) => boolean) => meshes.filter(of).map(({ name }) => name);
	const sizes = meshes
		.flatMap(({ material }) => [
			material.pbrMetallicRoughness?.baseColorTexture,
			material.pbrMetallicRoughness?.metallicRoughnessTexture,
			material.normalTexture,
		])
		.map((texture) => pngSize(image(texture) ?? Buffer.alloc(24)))
		.filter((size) => Math.max(...size) > MOST_PIXELS);

	report(
		meshes
			.filter(({ triangles }) => triangles.length > MOST_TRIANGLES)
			.map(({ name, triangles }) => `${name} (${triangles.length} triangles)`),
		`Roblox takes ${MOST_TRIANGLES} triangles a mesh. Split it, or make it simpler.`,
	);
	report(
		meshes
			.map((mesh) => ({ name: mesh.name, open: openEdges(mesh) }))
			.filter(({ open }) => open > 0)
			.map(({ name, open }) => `${name} (${open} edges)`),
		"these edges are open or have a face turned inside out, and Roblox doesn't draw a face from behind. Close the shape.",
	);
	report(
		names((mesh) => openEdges(mesh) === 0 && insideOut(mesh)),
		"every face is turned inwards, so Roblox draws only the far side. Turn them around.",
	);
	report(
		names(
			({ colors, material }) =>
				hasMaps(material) && colors?.some((color) => color.slice(0, 3).some((value) => value < 250)) === true,
		),
		"Roblox ignores vertex colours beside a normal or metal map. Paint them into the texture, or leave those maps out.",
	);
	report(
		names(
			({ material }) =>
				material.pbrMetallicRoughness?.baseColorFactor?.slice(0, 3).some((value) => value < 0.999) === true,
		),
		"Roblox doesn't promise to keep a material's plain colour. Paint it into the texture or the vertex colours.",
	);
	report(
		[...new Set(sizes.map((size) => size.join(" x ")))],
		`Roblox advises textures of ${MOST_PIXELS} x ${MOST_PIXELS} for something 20 studs wide, and smaller ones for less.`,
	);
	return problems;
}

/** Roblox's own mesh file, version 2.00: https://devforum.roblox.com/t/roblox-mesh-format/326114 */
export function meshFile({ positions, normals, uvs, colors, triangles }: Mesh, middle: Vector): Buffer {
	const sums = positions.map((): Vector => [0, 0, 0]);
	const across = positions.map((): Vector => [0, 0, 0]);
	for (const corners of triangles) {
		const [a, b, c] = corners.map((corner) => positions[corner] ?? [0, 0, 0]) as [Vector, Vector, Vector];
		const [ta, tb, tc] = corners.map((corner) => uvs[corner] ?? [0, 0]) as [number[], number[], number[]];
		const [e1, e2] = [minus(b, a), minus(c, a)];
		const [u1, v1] = [(tb[0] ?? 0) - (ta[0] ?? 0), (tb[1] ?? 0) - (ta[1] ?? 0)];
		const [u2, v2] = [(tc[0] ?? 0) - (ta[0] ?? 0), (tc[1] ?? 0) - (ta[1] ?? 0)];
		const area = u1 * v2 - u2 * v1;
		if (Math.abs(area) < 1e-12) continue;
		for (const corner of corners) {
			for (const axis of [0, 1, 2] as const) {
				(sums[corner] as Vector)[axis] += (e1[axis] * v2 - e2[axis] * v1) / area;
				(across[corner] as Vector)[axis] += (e2[axis] * u1 - e1[axis] * u2) / area;
			}
		}
	}
	const header = Buffer.from("version 2.00\n\x0c\x00\x28\x0c\0\0\0\0\0\0\0\0", "latin1");
	header.writeUInt32LE(positions.length, 17);
	header.writeUInt32LE(triangles.length, 21);
	const vertices = Buffer.alloc(positions.length * 40);
	for (const [index, position] of positions.entries()) {
		const at = index * 40;
		const normal = normals[index] ?? [0, 1, 0];
		const values = [...minus(position, middle), ...normal, ...(uvs[index] ?? [0, 0])];
		for (const [i, value] of values.entries()) vertices.writeFloatLE(value, at + i * 4);
		const sum = sums[index] ?? [0, 0, 0];
		const along = dot(sum, normal);
		const tangent = unit([sum[0] - normal[0] * along, sum[1] - normal[1] * along, sum[2] - normal[2] * along]);
		const way = dot(cross(normal, tangent), across[index] ?? [0, 0, 0]) < 0 ? -1 : 1;
		for (const [i, value] of [...tangent, way].entries()) vertices[at + 32 + i] = Math.round(value * 127 + 127);
		for (const [i, value] of (colors?.[index] ?? [255, 255, 255, 255]).entries()) vertices[at + 36 + i] = value;
	}
	const faces = Buffer.alloc(triangles.length * 12);
	for (const [index, corner] of triangles.flat().entries()) faces.writeUInt32LE(corner, index * 4);
	return Buffer.concat([header, vertices, faces]);
}

/** One channel of a picture, as grey. */
function channelOf({ width, height, pixels }: Picture, channel: number, factor: number): Buffer {
	const grey = Buffer.alloc(pixels.length);
	for (let at = 0; at < pixels.length; at += 3) grey.fill(Math.round((pixels[at + channel] ?? 0) * factor), at, at + 3);
	return writePng({ width, height, pixels: grey });
}

const escaped = (text: string) => text.replace(/[<>&"]/g, (found) => `&#${found.charCodeAt(0)};`);

/** A glTF model faces +Z and a Roblox one -Z. */
const facing = (mesh: Mesh): Mesh => {
	const around = ([x, y, z]: Vector): Vector => [-x, y, -z];
	return { ...mesh, positions: mesh.positions.map(around), normals: mesh.normals.map(around) };
};

type Maps = Partial<Record<"color" | "normal" | "roughness" | "metalness", string>>;

/** A mesh as the MeshPart it becomes. */
export interface Part {
	mesh: Mesh;
	size: Vector;
	middle: Vector;
	/** Red, green and blue, 0 to 255. */
	paint: number[];
	/** The names of its pictures. */
	maps: Maps;
	/** Whether its pictures go on a SurfaceAppearance, not on the part itself. */
	surface: boolean;
}

/** The model's parts, with its front to Roblox's front, and their pictures by name, as PNG. */
export function partsOf({ meshes, image }: Model): { parts: Part[]; pictures: Map<string, Buffer> } {
	const pictures = new Map<string, Buffer>();
	const picture = (kind: string, texture: Texture | undefined, made = (png: Buffer) => png) => {
		const png = image(texture);
		if (png === undefined || texture === undefined) return undefined;
		const name = `${kind}-${texture.index}`;
		if (!pictures.has(name)) pictures.set(name, made(png));
		return name;
	};
	const parts = meshes.map(facing).map((mesh): Part => {
		const { low, high } = boxOf([mesh]);
		const pbr = mesh.material.pbrMetallicRoughness;
		const channel = (kind: string, at: number, factor = 1) =>
			picture(`${kind}-${factor}`, pbr?.metallicRoughnessTexture, (png) => channelOf(readPng(png), at, factor));
		const surface = hasMaps(mesh.material);
		return {
			mesh,
			size: minus(high, low).map((value) => Math.max(value, 0.001)) as Vector,
			middle: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2],
			paint: (pbr?.baseColorFactor ?? [1, 1, 1]).slice(0, 3).map((value) => Math.round(seen(value) * 255)),
			maps: {
				color: picture("color", pbr?.baseColorTexture),
				...(surface && {
					normal: picture("normal", mesh.material.normalTexture),
					roughness: channel("roughness", 1, pbr?.roughnessFactor),
					metalness: channel("metalness", 2, pbr?.metallicFactor),
				}),
			},
			surface,
		};
	});
	return { parts, pictures };
}

/** Writes the model into a folder, and returns the .rbxmx. */
export function writeModel(model: Model, folder: string): string {
	const { parts, pictures } = partsOf(model);
	const write = (name: string, content: Buffer) => {
		const file = path.join(folder, name);
		fs.writeFileSync(file, content);
		return escaped(pathToFileURL(path.resolve(file)).href);
	};
	const urls = new Map([...pictures].map(([name, png]) => [name, write(`${name}.png`, png)]));
	const content = (name: string, url: string | undefined) =>
		url === undefined ? "" : `<Content name="${name}"><url>${url}</url></Content>`;
	const picture = (name: string, key: string | undefined) => content(name, urls.get(key ?? ""));
	const vector = (name: string, values: Vector) =>
		`<Vector3 name="${name}"><X>${values[0]}</X><Y>${values[1]}</Y><Z>${values[2]}</Z></Vector3>`;

	const items = parts.map(({ mesh, size, middle, paint, maps, surface }, index) => {
		const appearance = surface
			? `<Item class="SurfaceAppearance"><Properties>${picture("ColorMap", maps.color)}${picture("NormalMap", maps.normal)}${picture("RoughnessMap", maps.roughness)}${picture("MetalnessMap", maps.metalness)}</Properties></Item>`
			: "";
		return `<Item class="MeshPart"><Properties><string name="Name">${escaped(mesh.name)}</string><bool name="Anchored">true</bool><CoordinateFrame name="CFrame"><X>${middle[0]}</X><Y>${middle[1]}</Y><Z>${middle[2]}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame><Color3uint8 name="Color3uint8">${0xff000000 + ((paint[0] ?? 0) << 16) + ((paint[1] ?? 0) << 8) + (paint[2] ?? 0)}</Color3uint8><token name="Material">256</token>${vector("size", size)}${vector("InitialSize", size)}${content("MeshId", write(`mesh-${index}.mesh`, meshFile(mesh, middle)))}${surface ? "" : picture("TextureID", maps.color)}</Properties>${appearance}</Item>`;
	});
	const file = path.join(folder, "model.rbxmx");
	fs.writeFileSync(
		file,
		`<roblox version="4"><Item class="Model"><Properties><string name="Name">Model</string></Properties>${items.join("")}</Item></roblox>\n`,
	);
	return file;
}
