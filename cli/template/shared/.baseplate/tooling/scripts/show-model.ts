// `mise run render --model <file> --studio`: the model in the Studio of this game's session, and a picture of it there
// from where r-object's was taken. It gets there as bytes over Studio's MCP: an upload is permanent, and a model
// passed through an agent's own tool call would cost it as many words as the model has numbers.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { readPng } from "../lib/contact-sheet.ts";
import { type Model, partsOf } from "../lib/glb.ts";
import { type Client, connect } from "../lib/mcp-client.ts";
import { realHost, studioLauncher } from "./studio-mcp.ts";
import { findStudio, forge } from "./studio-session.ts";

/** Studio took four times this in one message, and never answered one of twenty times it. */
const PIECE = 1_000_000;
/** How high above the ground it stands, clear of the map. */
const HEIGHT = 1000;
const PATIENCE = 60_000;

/** The model as show-model.luau reads it: the length of a JSON header, the header, and what that points at. */
export function bytesOf(model: Model, name: string): Buffer {
	const { parts, pictures } = partsOf(model);
	const blobs: Buffer[] = [];
	let at = 0;
	const add = (blob: Buffer) => {
		blobs.push(blob);
		at += blob.length;
		return at - blob.length;
	};
	const header = {
		name,
		height: HEIGHT,
		pictures: Object.fromEntries(
			[...pictures].map(([key, png]) => {
				const { width, height, pixels } = readPng(png);
				const withAlpha = Buffer.alloc(width * height * 4, 255);
				for (let i = 0; i < width * height; i++) pixels.copy(withAlpha, i * 4, i * 3, i * 3 + 3);
				return [key, { at: add(withAlpha), width, height }];
			}),
		),
		parts: parts.map(({ mesh, middle, paint, maps, surface }) => {
			const { positions, normals, uvs, colors, triangles } = mesh;
			const blob = Buffer.alloc(positions.length * 36 + triangles.length * 12);
			for (const [vertex, position] of positions.entries()) {
				const centered = position.map((value, axis) => value - (middle[axis] ?? 0));
				const numbers = [...centered, ...(normals[vertex] ?? [0, 1, 0]), ...(uvs[vertex] ?? [0, 0])];
				for (const [i, value] of numbers.entries()) blob.writeFloatLE(value, vertex * 36 + i * 4);
				blob.set(colors?.[vertex] ?? [255, 255, 255, 255], vertex * 36 + 32);
			}
			for (const [i, corner] of triangles.flat().entries()) blob.writeUInt32LE(corner, positions.length * 36 + i * 4);
			const [vertices, count] = [positions.length, triangles.length];
			return { name: mesh.name, at: add(blob), vertices, triangles: count, middle, paint, maps, surface };
		}),
	};
	const json = Buffer.from(JSON.stringify(header));
	const length = Buffer.alloc(4);
	length.writeUInt32LE(json.length);
	return Buffer.concat([length, json, ...blobs]);
}

/** Where a camera of r-object's summary.json stands, and a point in front of it. */
export function cameraIn([x = 0, y = 0, z = 0, ...turn]: number[]) {
	const back = [turn[2] ?? 0, turn[5] ?? 0, turn[8] ?? 0];
	const position = [x, y + HEIGHT, z];
	return {
		camera_position: position,
		look_at_position: position.map((value, axis) => value - (back[axis] ?? 0) * 10),
	};
}

async function show(client: Client, studio: string, model: Model, name: string) {
	const run = (code: string) => client.call("execute_luau", { studio_id: studio, datamodel_type: "Edit", code });
	const packed = zlib.zstdCompressSync(bytesOf(model, name)).toString("base64");
	await run("shared.baseplateModel = {}");
	for (let at = 0; at < packed.length; at += PIECE)
		await run(`table.insert(shared.baseplateModel, "${packed.slice(at, at + PIECE)}")`);
	const [answer] = await run(fs.readFileSync(path.join(import.meta.dirname, "show-model.luau"), "utf8"));
	if (answer?.text !== "shown") throw new Error(answer?.text ?? "Studio said nothing");
}

/** Shows it and writes the picture, from `out`'s summary.json; returns what to tell. Throws when it can't. */
export async function showInStudio(model: Model, file: string, view: string, out: string): Promise<string> {
	const place = forge(["status"]).data?.services?.studio?.place;
	const launcher = studioLauncher(realHost);
	const studio = place && (await findStudio(path.basename(place)))?.ids[0];
	if (!launcher || !studio) throw new Error("this game isn't open in Studio: run `mise run studio` first");
	const summary = JSON.parse(fs.readFileSync(path.join(out, "summary.json"), "utf8")) as {
		views: { name: string; camera: number[] }[];
	};
	const camera = cameraIn(summary.views.find(({ name }) => name === view)?.camera ?? []);
	const name = `${path.basename(file, path.extname(file))} (not uploaded)`;
	const client = await connect(launcher, PATIENCE);
	try {
		await show(client, studio, model, name);
		const where = { studio_id: studio, datamodel_type: "Edit", capture_id: "model", ...camera };
		const shot = (await client.call("screen_capture", where)).find(({ type }) => type === "image");
		if (shot?.data === undefined) throw new Error("Studio gave no picture");
		const picture = path.join(out, `studio-${view}.${shot.mimeType === "image/png" ? "png" : "jpg"}`);
		fs.writeFileSync(picture, Buffer.from(shot.data, "base64"));
		return `In Studio (open it): ${picture}  it is workspace["${name}"], ${HEIGHT} studs up, until that Studio closes; saves and playtests leave it out`;
	} finally {
		client.close();
	}
}
