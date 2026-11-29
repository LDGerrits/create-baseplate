// `mise run render [instance]`: pictures of the built game, from above at an angle and straight down,
// framed on an instance (`Workspace.Town`) or on the whole map. Each picture goes in
// build/render/<instance>/; the previous one of the same instance moves to <folder>.before and the new
// one takes its camera, so ror's diff of the two says what changed and where.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { studioDefaults } from "./studio.ts";

/** The folder a render of `target` goes in. */
export const renderFolder = (target: string | undefined) =>
	path.join("build", "render", target === undefined || target === "" ? "map" : target.replace(/[^\w.-]/g, "-"));

/** ror's arguments: the same camera as the render before, when there is one. */
export function renderArgs(place: string, out: string, target: string | undefined, before: string | undefined) {
	const framing =
		before !== undefined
			? ["--camera-from", before]
			: ["--views", "iso,top", ...(target === undefined || target === "" ? [] : ["--focus", target])];
	return ["render", place, ...framing, "--ids", "--json", "--out", out];
}

if (import.meta.main) {
	const target = process.argv[2] || undefined;
	const place = path.join("build", "game.rbxl");
	if (!fs.existsSync(place)) {
		console.error(`${place} is missing: \`mise run render\` builds it first, so run it through mise.`);
		process.exit(1);
	}
	const out = renderFolder(target);
	const before = `${out}.before`;
	fs.rmSync(before, { recursive: true, force: true });
	const hadOne = fs.existsSync(path.join(out, "summary.json"));
	if (hadOne) fs.renameSync(out, before);
	else fs.rmSync(out, { recursive: true, force: true });
	const shell = process.platform === "win32";
	// ror draws Roblox's built-in textures (the spawn's decal, skies) from an installed Studio.
	const content = process.env.ROR_ROBLOX_CONTENT ?? studioDefaults().RUR_ROBLOX_CONTENT;
	const env = content === undefined ? process.env : { ...process.env, ROR_ROBLOX_CONTENT: content };
	const run = spawnSync("ror", renderArgs(place, out, target, hadOne ? before : undefined), {
		encoding: "utf8",
		shell,
		env,
	});
	if (run.status !== 0) {
		console.error(run.stderr || run.stdout || run.error?.message);
		process.exit(run.status ?? 1);
	}
	const pictures = fs
		.readdirSync(out)
		.filter((file) => file.endsWith(".png") && !file.endsWith(".ids.png"))
		.map((file) => path.join(out, file));
	console.log(`Pictures (open each one):\n${pictures.map((file) => `  ${file}`).join("\n")}`);
	const missing = run.stderr
		.split("\n")
		.filter((line) => line.startsWith("ror: missing"))
		.slice(0, 5);
	if (missing.length > 0) console.log(`Not drawn (ror couldn't load these; Studio shows them):\n${missing.join("\n")}`);
	if (hadOne) {
		const diff = spawnSync("ror", ["diff", before, out], { encoding: "utf8", shell });
		console.log(`Since the last render of ${target ?? "the map"} (${before}):\n${(diff.stdout || diff.stderr).trim()}`);
	}
}
