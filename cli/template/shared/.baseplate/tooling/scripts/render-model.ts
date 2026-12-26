// `mise run render --model <file>`: pictures of a 3D model as Roblox would show it, before it is uploaded, with its
// size, its triangles and what Roblox would refuse or leave out. Drawn from a copy with local meshes and textures. The
// file is a .glb, or a script that builds one with three.js (models/build.mjs), whose .glb is written beside it.
import fs from "node:fs";
import path from "node:path";
import spawn from "cross-spawn";
import { contactSheet, readPng, writePng } from "../lib/contact-sheet.ts";
import { gameRoot, gameSettings } from "../lib/game.ts";
import { boxOf, type Model, problemsOf, readGlb, writeModel } from "../lib/glb.ts";
import { showInStudio } from "./show-model.ts";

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

export async function renderModel(file: string, view: string | undefined, studio: boolean, env: NodeJS.ProcessEnv) {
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
	const lighting = gameSettings(root).managed === "full" ? ["--lighting-from", path.join("build", "game.rbxl")] : [];
	const views = ["--views", view ?? SIDES.join(","), "--size", "960x720"];
	const drawn = spawn.sync("r-object", ["render", scene, ...views, ...lighting, "--json", "--out", out], {
		encoding: "utf8",
		env,
	});
	if (drawn.status !== 0) return fail(drawn.stderr || drawn.stdout || String(drawn.error?.message));
	const picture = path.join(out, `${view ?? "sheet"}.png`);
	if (view === undefined) {
		const pictures = SIDES.map((side) => readPng(fs.readFileSync(path.join(out, `${side}.png`))));
		fs.writeFileSync(picture, writePng(contactSheet(pictures)));
	}
	const what = view === undefined ? `  ${SIDES.join(", ")}, in rows; each by itself is beside it` : "";
	console.log(`Picture (open it): ${picture}${what}`);
	if (!studio) return;
	try {
		console.log(await showInStudio(model, source, view ?? "iso", out));
	} catch (error) {
		fail(`couldn't show it in Studio: ${error instanceof Error ? error.message : String(error)}`);
	}
}
