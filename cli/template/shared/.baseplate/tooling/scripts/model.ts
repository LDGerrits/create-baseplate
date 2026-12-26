// `mise run model <file>`: pictures of a 3D model as Roblox would show it, before it is uploaded, with its
// size, its triangles and what Roblox would refuse or leave out. Drawn from a copy with local meshes and textures. The
// file is a .glb, or a script that builds one with three.js (models/build.mjs), whose .glb is written beside it.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import spawn from "cross-spawn";
import { contactSheet, readPng, writePng } from "../lib/contact-sheet.ts";
import { gameRoot, gameSettings, placesOf } from "../lib/game.ts";
import { boxOf, type Model, problemsOf, readGlb, writeModel } from "../lib/glb.ts";
import { drawingEnv } from "./render.ts";

const SIDES = ["iso", "front", "right", "back"];
const MODELS = path.resolve(import.meta.dirname, "../models");
const VIEWS = [...SIDES, "left", "top", "bottom"];

/** The model's size and triangles, and what is wrong with it. */
export function reportOf(model: Model): string {
	const { low, high } = boxOf(model.meshes);
	const [wide, tall, deep] = low.map((value, axis) => ((high[axis] ?? 0) - value).toFixed(2));
	const problems = problemsOf(model);
	return [
		`${wide} studs wide, ${tall} high, ${deep} deep (a character is about 5 high)`,
		...model.meshes.map(({ name, triangles }) => `  ${name}: ${triangles.length} triangles`),
		...(problems.length > 0 ? ["To fix before it's uploaded:", ...problems.map((problem) => `  ${problem}`)] : []),
	].join("\n");
}

const fail: (why: string) => never = (why) => {
	console.error(`✗ ${why}`);
	process.exit(1);
};

/** The lighting of the game's first place that is built. A map kept in Studio keeps its Lighting there too. */
function lightingOf(root: string): string[] {
	if (gameSettings(root).managed !== "full") return [];
	const built = placesOf(root).map(({ dir }) => path.join(root, dir, "build", "game.rbxl"));
	const place = built.find((file) => fs.existsSync(file));
	return place === undefined ? [] : ["--lighting-from", place];
}

/** Runs the script and returns the .glb it made. */
function build(script: string, env: NodeJS.ProcessEnv): string {
	const install = ["install", "--dir", MODELS, "--frozen-lockfile", "--silent"];
	const installed = spawn.sync("pnpm", install, { encoding: "utf8", env });
	if (installed.status !== 0)
		return fail(`couldn't install three.js: ${installed.stdout || installed.stderr || installed.error?.message}`);
	const glb = script.replace(/\.mjs$/, ".glb");
	const built = spawn.sync("node", [path.join(MODELS, "build.mjs"), script, glb], { stdio: "inherit", env });
	return built.status === 0 ? glb : fail(`${path.basename(script)} failed, so there is no model`);
}

function picture(file: string, view: string | undefined, env: NodeJS.ProcessEnv) {
	if (view !== undefined && !VIEWS.includes(view)) return fail(`--view is one of ${VIEWS.join(", ")}, not "${view}"`);
	const root = gameRoot();
	const given = path.resolve(root, file);
	if (!/\.(glb|mjs)$/.test(file) || !fs.existsSync(given))
		return fail(`${file} is no model: name a .glb file, or an .mjs script that builds one with three.js`);
	const source = file.endsWith(".mjs") ? build(given, env) : given;
	const out = path.join("build", "render", "model", path.basename(source, ".glb"));
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(out, { recursive: true });
	let model: Model;
	let scene: string;
	try {
		model = readGlb(fs.readFileSync(source));
		console.log(reportOf(model));
		scene = writeModel(model, out);
	} catch (error) {
		return fail(`${file}: ${error instanceof Error ? error.message : String(error)}`);
	}
	const views = ["--views", view ?? SIDES.join(","), "--size", "960x720"];
	const drawn = spawn.sync("r-object", ["render", scene, ...views, ...lightingOf(root), "--json", "--out", out], {
		encoding: "utf8",
		env,
	});
	if (drawn.status !== 0) return fail(drawn.stderr || drawn.stdout || String(drawn.error?.message));
	const drawing = path.join(out, `${view ?? "sheet"}.png`);
	if (view === undefined) {
		const pictures = SIDES.map((side) => readPng(fs.readFileSync(path.join(out, `${side}.png`))));
		fs.writeFileSync(drawing, writePng(contactSheet(pictures)));
	}
	const what = view === undefined ? `  ${SIDES.join(", ")}, in rows; each by itself, larger, is beside it` : "";
	console.log(`Picture (open it): ${drawing}${what}`);
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({ options: { view: { type: "string" } }, allowPositionals: true });
	picture(positionals[0] ?? "", values.view, drawingEnv());
}
