// Runs a model's script and writes what it builds as a .glb: `node build.mjs art/chest.mjs art/chest.glb`. The script
// exports a function that gets three.js and returns a group; each child of the group becomes one mesh.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createCanvas, ImageData } from "@napi-rs/canvas";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

/** A canvas to paint a texture on: `new THREE.CanvasTexture(canvas(512, 512))`. */
const canvas = (width = 1, height = 1) =>
	// Its data() makes three.js take the canvas for raw pixels.
	Object.assign(createCanvas(width, height), { data: undefined });

// What three.js takes from a browser.
globalThis.ImageData ??= ImageData;
globalThis.document ??= { createElement: () => canvas() };
globalThis.HTMLCanvasElement ??= class {
	static [Symbol.hasInstance](value) {
		return typeof value?.getContext === "function";
	}
};
globalThis.FileReader ??= class {
	async readAsArrayBuffer(blob) {
		this.result = await blob.arrayBuffer();
		this.onloadend?.();
	}
	async readAsDataURL(blob) {
		this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString("base64")}`;
		this.onloadend?.();
	}
};

/** One mesh's triangles where `part` has them, with its plain colour as vertex colours. */
function triangles(mesh, part, textured) {
	const { geometry, material } = mesh;
	const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
	if (material.flatShading) flat.computeVertexNormals();
	const painted = material.vertexColors ? flat.getAttribute("color") : undefined;
	const count = flat.getAttribute("position").count;
	if (!textured) {
		const { r, g, b } = material.color;
		const colors = Array.from({ length: count }, (_, i) => [
			r * (painted?.getX(i) ?? 1),
			g * (painted?.getY(i) ?? 1),
			b * (painted?.getZ(i) ?? 1),
		]);
		flat.setAttribute("color", new THREE.Float32BufferAttribute(colors.flat(), 3));
	}
	const kept = ["position", "normal", textured ? "uv" : "color"];
	for (const name of Object.keys(flat.attributes)) if (!kept.includes(name)) flat.deleteAttribute(name);
	flat.morphAttributes = {};
	const place = part.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
	flat.applyMatrix4(place);
	if (place.determinant() < 0) {
		// A mirrored triangle faces inwards until two of its corners change places.
		for (const { array, itemSize } of Object.values(flat.attributes))
			for (let at = 0; at < array.length; at += itemSize * 3) {
				const first = array.slice(at, at + itemSize);
				array.copyWithin(at, at + itemSize, at + itemSize * 2);
				array.set(first, at + itemSize);
			}
	}
	return flat;
}

/** What a material sets as one value for all of it, which a MeshPart has no texture or vertex colour for. */
const leftBehind = ({ opacity, metalness, metalnessMap, emissive, emissiveIntensity }) => [
	...(opacity < 1 ? ["opacity"] : []),
	...(metalness > 0 && !metalnessMap ? ["metalness"] : []),
	...(emissive?.getHex() > 0 && emissiveIntensity > 0 ? ["emissive"] : []),
];

/** One mesh of all that is under `part`, which keeps its own origin to turn around. */
function meshOf(part, index) {
	const meshes = [];
	part.traverse((one) => one.isMesh && meshes.push(one));
	if (meshes.length === 0) return undefined;
	const name = part.name || `Part${index + 1}`;
	if (meshes.some((mesh) => mesh.isInstancedMesh))
		throw new Error(`${name} has an InstancedMesh: add a mesh for each copy, as they become one mesh anyway`);
	if (meshes.some((mesh) => Array.isArray(mesh.material)))
		throw new Error(`${name} has a mesh with a list of materials: give each its own mesh`);
	const lost = new Set(meshes.flatMap((mesh) => leftBehind(mesh.material)));
	if (lost.size > 0)
		console.log(
			`${name}: ${[...lost].join(", ")} can't come along. Make what needs it a child of its own, and set its Transparency or Material in Roblox after the import.`,
		);
	const [{ material }] = meshes;
	const textured = Boolean(material.map);
	if (meshes.some((mesh) => (textured ? mesh.material !== material : mesh.material.map)))
		throw new Error(`${name} mixes materials: one with a texture is for the whole part`);
	const merged = mergeVertices(mergeGeometries(meshes.map((mesh) => triangles(mesh, part, textured))));
	const mesh = new THREE.Mesh(
		merged,
		textured ? material.clone() : new THREE.MeshStandardMaterial({ vertexColors: true }),
	);
	// The exporter turns the green of a normal map around when a mesh has no tangents, as if it came from a .glb.
	mesh.material.normalScale?.multiply(new THREE.Vector2(1, -1));
	mesh.name = name;
	part.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
	return mesh;
}

const [script, file] = process.argv.slice(2);
const { default: build } = await import(pathToFileURL(path.resolve(script)).href);
if (typeof build !== "function") throw new Error(`${script} has to export a function: export default ({ THREE }) => …`);
const model = await build({ THREE, canvas, addon: (name) => import(`three/addons/${name}`) });
if (!model?.isObject3D) throw new Error(`${script} has to return a THREE.Group`);
model.updateMatrixWorld(true);
const parts = model.children.map(meshOf).filter((mesh) => mesh !== undefined);
if (parts.length === 0) throw new Error(`${script} returned a group without a mesh in it`);
const glb = await new GLTFExporter().parseAsync(new THREE.Group().add(...parts), { binary: true, trs: true });
fs.writeFileSync(file, Buffer.from(glb));
