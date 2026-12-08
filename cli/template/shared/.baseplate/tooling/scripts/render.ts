// `mise run render [--focus <instance>]`: pictures of the built game, from above at an angle and
// straight down, framed on an instance (`Workspace.Town`) or on the whole map. Each picture goes in
// build/render/<instance>/; a new one takes the last one's camera, and once it is drawn the last one
// moves to <folder>.before, so ror's diff of the two says what changed and where. A render that fails
// leaves the last one as it was.
import fs from "node:fs";
import path from "node:path";
import spawn from "cross-spawn";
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

/** The pictures among a render's files: `--ids` also writes each view's ids and depth, which are data. */
export const picturesOf = (files: string[]) =>
	files.filter((file) => file.endsWith(".png") && !file.endsWith(".ids.png") && !file.endsWith(".depth.png"));

/** What ror couldn't load and so didn't draw, from its JSON summary. */
export function missingOf(stdout: string): string[] {
	try {
		const { stats } = JSON.parse(stdout) as { stats?: { missing?: unknown } };
		return Array.isArray(stats?.missing) ? stats.missing.map(String) : [];
	} catch {
		return [];
	}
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
	const fresh = `${out}.new`;
	const hadOne = fs.existsSync(path.join(out, "summary.json"));
	fs.rmSync(fresh, { recursive: true, force: true });
	// ror draws Roblox's built-in textures (the spawn's decal, skies) from an installed Studio.
	const content = process.env.ROR_ROBLOX_CONTENT ?? studioDefaults().RUR_ROBLOX_CONTENT;
	const env = content === undefined ? process.env : { ...process.env, ROR_ROBLOX_CONTENT: content };
	const run = spawn.sync("ror", renderArgs(place, fresh, target, hadOne ? out : undefined), { encoding: "utf8", env });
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
	const missing = missingOf(run.stdout).slice(0, 5);
	if (missing.length > 0) {
		console.log(
			`Not drawn (ror couldn't load these; Studio shows them):\n${missing.map((line) => `  ${line}`).join("\n")}`,
		);
	}
	if (hadOne) {
		const diff = spawn.sync("ror", ["diff", before, out], { encoding: "utf8" });
		console.log(`Since the last render of ${target ?? "the map"} (${before}):\n${(diff.stdout || diff.stderr).trim()}`);
	}
}
