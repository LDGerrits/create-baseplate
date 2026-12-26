// `mise run render [--focus <instance>]`: pictures of the built game, from above at an angle and
// straight down, framed on an instance (`Workspace.Town`) or on the whole map. Each picture goes in
// build/render/<instance>/; a new one takes the last one's camera, and once it is drawn the last one
// moves to <folder>.before, so r-object's diff of the two says what changed and where. A render that fails
// leaves the last one as it was. With --script, what a script builds instead (render-script.ts),
// and with --model a 3D model from a file (render-model.ts).
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import spawn from "cross-spawn";
import { gameSettings } from "../lib/game.ts";
import { worthTelling } from "../lib/left-out.ts";
import { renderModel } from "./render-model.ts";
import { renderScript } from "./render-script.ts";
import { studioDefaults } from "./studio.ts";

export const renderFolder = (target: string | undefined) =>
	path.join("build", "render", target === undefined || target === "" ? "map" : target.replace(/[^\w.-]/g, "-"));

export function renderArgs(place: string, out: string, target: string | undefined, before: string | undefined) {
	const framing =
		before !== undefined
			? ["--camera-from", before]
			: ["--views", "iso,top", ...(target === undefined || target === "" ? [] : ["--focus", target])];
	return ["render", place, ...framing, "--ids", "--json", "--out", out];
}

/** The pictures among a render's files: `--ids` also writes each view's ids and depth, which are data. */
export const picturesOf = (files: string[]) =>
	files.filter((file) => file.endsWith(".png") && !file.endsWith(".ids.png") && !file.endsWith(".depth.png"));

export function missingOf(stdout: string): string[] {
	try {
		const { stats } = JSON.parse(stdout) as { stats?: { missing?: unknown } };
		return Array.isArray(stats?.missing) ? stats.missing.map(String) : [];
	} catch {
		return [];
	}
}

if (import.meta.main) {
	const text = { type: "string" } as const;
	const flag = { type: "boolean" } as const;
	const { values } = parseArgs({
		options: {
			focus: text,
			script: text,
			model: text,
			moments: text,
			seconds: text,
			view: text,
			studio: flag,
			help: flag,
		},
	});
	// `mise run render -- --help` comes here; without the `--`, mise answers it.
	if (values.help) process.exit(spawn.sync("mise", ["run", "render", "--help"], { stdio: "inherit" }).status ?? 1);
	const target = values.focus;
	const place = path.join("build", "game.rbxl");
	if (!fs.existsSync(place)) {
		console.error(`${place} is missing: \`mise run render\` builds it first, so run it through mise.`);
		process.exit(1);
	}
	// r-object draws Roblox's built-in textures (the spawn's decal, skies) from an installed Studio, and run by
	// itself doesn't find Windows' from WSL, as r-interface does.
	const content = process.env.R_OBJECT_ROBLOX_CONTENT ?? studioDefaults().R_OBJECT_ROBLOX_CONTENT;
	const env = content === undefined ? process.env : { ...process.env, R_OBJECT_ROBLOX_CONTENT: content };
	if (values.script !== undefined) {
		renderScript(values.script, values, env, missingOf);
		process.exit(0);
	}
	if (values.model !== undefined) {
		await renderModel(values.model, values.view, values.studio === true, env);
		process.exit(0);
	}
	if (gameSettings().managed === "partial") {
		console.error(
			"✗ this game's map is kept in Studio, not in its files, so there is none to picture here. `--script <file.luau>` pictures what a script builds, and `--model <file>` a 3D model.",
		);
		process.exit(1);
	}
	const alone = ["moments", "seconds", "view"].find((flag) => flag in values);
	if (alone !== undefined) {
		console.error(`✗ --${alone} goes with --script: \`mise run render --script build/look.luau --${alone} …\``);
		process.exit(1);
	}
	if (values.studio) {
		console.error("✗ --studio goes with --model: `mise run render --model art/chest.mjs --studio`");
		process.exit(1);
	}
	const out = renderFolder(target);
	const before = `${out}.before`;
	const fresh = `${out}.new`;
	const hadOne = fs.existsSync(path.join(out, "summary.json"));
	fs.rmSync(fresh, { recursive: true, force: true });
	const run = spawn.sync("r-object", renderArgs(place, fresh, target, hadOne ? out : undefined), {
		encoding: "utf8",
		env,
	});
	if (run.status !== 0) {
		fs.rmSync(fresh, { recursive: true, force: true });
		console.error(run.stderr || run.stdout || run.error?.message);
		process.exit(run.status ?? 1);
	}
	fs.rmSync(before, { recursive: true, force: true });
	if (hadOne) fs.renameSync(out, before);
	else fs.rmSync(out, { recursive: true, force: true });
	fs.renameSync(fresh, out);
	const pictures = picturesOf(fs.readdirSync(out)).map((file) => path.join(out, file));
	console.log(`Pictures (open each one):\n${pictures.map((file) => `  ${file}`).join("\n")}`);
	const missing = worthTelling(missingOf(run.stdout)).slice(0, 5);
	if (missing.length > 0) {
		console.log(
			`Not drawn (r-object couldn't load these; Studio shows them):\n${missing.map((line) => `  ${line}`).join("\n")}`,
		);
	}
	if (hadOne) {
		const diff = spawn.sync("r-object", ["diff", before, out], { encoding: "utf8" });
		console.log(`Since the last render of ${target ?? "the map"} (${before}):\n${(diff.stdout || diff.stderr).trim()}`);
	}
}
