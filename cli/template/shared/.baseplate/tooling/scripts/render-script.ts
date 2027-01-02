// `mise run render --script <file.luau>`: pictures of what a script builds into the Workspace, with the game's
// code mounted where the game has it, so the script can require it: from four sides, or with --moments from one
// side at several moments, always together in one picture. The map is there while the script runs, but isn't drawn:
// a script that waits is recorded again for that much longer, and pictured from when it was done.
import fs from "node:fs";
import path from "node:path";
import spawn from "cross-spawn";
import { contactSheet, readPng, writePng } from "../lib/contact-sheet.ts";
import { fromGameRoot, gameProjectOf, gameRoot, gameSettings } from "../lib/game.ts";
import { worthTelling } from "../lib/left-out.ts";
import { scriptsOf, sourceNamer } from "../lib/trace.ts";

const SIDES = ["iso", "front", "right", "top"];
const VIEWS = [...SIDES, "back", "left", "bottom"];
const MOST_MOMENTS = 24;
const MOST_LINES = 100;
const MOST_OUTPUT = 64 * 1024 * 1024;
const BUILT = "__built__";
const A_FRAME = 1 / 60;

export interface Asked {
	moments: number | undefined;
	seconds: number;
	view: string | undefined;
}

/** What the task's flags ask for, or what is wrong with them. */
export function readAsked(flags: { moments?: string; seconds?: string; view?: string }): Asked | string {
	const moments = flags.moments === undefined ? undefined : Number(flags.moments);
	if (moments !== undefined && !(Number.isInteger(moments) && moments >= 2 && moments <= MOST_MOMENTS))
		return `--moments is a number of pictures from 2 to ${MOST_MOMENTS}, not "${flags.moments}"`;
	const seconds = Number(flags.seconds ?? 1);
	if (!(seconds > 0 && seconds <= 60)) return `--seconds is a time from 0 to 60, not "${flags.seconds}"`;
	if (flags.view !== undefined && !VIEWS.includes(flags.view))
		return `--view is one of ${VIEWS.join(", ")}, not "${flags.view}"`;
	return { moments, seconds, view: flags.view };
}

/** The moments to draw, from the start to the end. */
export const momentsOf = (count: number, seconds: number, from = 0) =>
	Array.from({ length: count }, (_, i) => Number((from + (seconds * i) / (count - 1)).toFixed(3)));

/**
 * The script as `r-engine record` runs one. It begins the first line, so that errors name its own lines. What the
 * Workspace held before goes when the script is done, but for what it built into.
 */
export const harnessOf = (source: string) =>
	`return function() local old = {} for _, one in workspace:GetDescendants() do old[one] = true end game:GetService("StarterGui"):SetCoreGuiEnabled(Enum.CoreGuiType.All, false) local made = (function() ${source}
end)()
if type(made) == "function" then made = made({}) end
if typeof(made) == "Instance" and made.Parent == nil then made.Parent = workspace end
local used = {}
for _, one in workspace:GetDescendants() do
	local at = if old[one] then nil else one.Parent
	while at do
		used[at] = true
		at = at.Parent
	end
end
for one in old do
	if not used[one] and not one:IsA("Terrain") and not one:IsA("Camera") then one:Destroy() end
end
print("${BUILT} " .. workspace.DistributedGameTime)
end`;

export interface Said {
	kind: string;
	message: string;
	trace?: string;
}

/** What was printed and raised in the recording in `folder`, or nothing when r-engine recorded none. */
function saidIn(folder: string): Said[] | undefined {
	try {
		return (JSON.parse(fs.readFileSync(path.join(folder, "events.json"), "utf8")) as { output: Said[] }).output;
	} catch {
		return undefined;
	}
}

/** When the script was done and the map gone, in the recording; nothing while the script is still running. */
export function builtAt(output: Said[]): number | undefined {
	const said = output.find(({ message }) => message.startsWith(BUILT));
	return said === undefined ? undefined : Number(said.message.slice(BUILT.length));
}

/** Where the pictures start: at once, or after the script's waits, a frame on so that the map is gone. */
export const startOf = (built: number | undefined) =>
	built === undefined || built === 0 ? 0 : Number((built + A_FRAME).toFixed(3));

export function drawArgs(folder: string, { moments, seconds, view }: Asked, lighting: string[], from = 0): string[] {
	const scene = [path.join(folder, "scene.rbxm"), "--playback", path.join(folder, "playback.json")];
	const drawn = [...lighting, "--size", "960x720", "--json", "--out", folder];
	return moments === undefined
		? [
				"render",
				...scene,
				"--time",
				String(Number((from + seconds).toFixed(3))),
				"--views",
				view ?? SIDES.join(","),
				...drawn,
			]
		: [
				...["video", ...scene, "--times", momentsOf(moments, seconds, from).join(","), "--sheet", String(moments)],
				...["--format", "png", "--view", view ?? "iso", ...drawn],
			];
}

/** What the script printed and raised, by its own name and lines. */
export function saidOf(output: Said[], file: string): string {
	const lines = output
		.filter(({ message }) => !message.startsWith(BUILT) && !message.startsWith("Requested module experienced"))
		.flatMap(({ kind, message, trace = "" }) => [
			...`${kind === "print" ? "" : `[${kind}] `}${message}`.split("\n"),
			...trace.split("\n").filter((frame) => !frame.startsWith("r-interface.")),
		])
		.filter((line) => line.trim() !== "")
		.map((line) => line.replaceAll(/ReplicatedStorage\.RInterfaceFixtures\.[\w-]+:/g, `${file}:`));
	const more = lines.length - MOST_LINES;
	return [...(more > 0 ? [`… ${more} lines before these`] : []), ...lines.slice(-MOST_LINES)].join("\n");
}

const fail = (why: string): never => {
	console.error(`✗ ${why}`);
	process.exit(1);
};

export function renderScript(
	file: string,
	flags: Parameters<typeof readAsked>[0],
	env: NodeJS.ProcessEnv,
	missingOf: (stdout: string) => string[],
) {
	const asked = readAsked(flags);
	if (typeof asked === "string") return fail(asked);
	const root = gameRoot();
	const script = path.resolve(root, file);
	if (!fs.statSync(script, { throwIfNoEntry: false })?.isFile())
		return fail(`${file} is no file: name a .luau file that builds what you want to see`);
	const project = gameProjectOf(root, path.relative(root, process.cwd()).replaceAll("\\", "/") || ".");
	const out = path.join("build", "render", "script", path.basename(file).replace(/\.luau?$/, ""));
	const source = fs.readFileSync(script, "utf8");
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(out, { recursive: true });
	const harness = path.join(out, "script.luau");
	fs.writeFileSync(harness, harnessOf(source));
	const record = (seconds: number) => {
		const args = ["record", "--harness", harness, "--out", out, "--seconds", String(seconds)];
		return spawn.sync("r-engine", [...args, "--rojo", project], {
			encoding: "utf8",
			env,
			maxBuffer: MOST_OUTPUT,
		});
	};
	let ran = record(asked.seconds);
	if (ran.error) return fail(`couldn't start r-engine (${ran.error.message}); run it through mise: mise run render`);
	const built = builtAt(saidIn(out) ?? []);
	const from = startOf(built);
	if (from > 0) ran = record(Number((from + asked.seconds).toFixed(3)));
	const output = saidIn(out);
	const said = output === undefined ? ran.stderr.trim() : sourceNamer(scriptsOf(project))(saidOf(output, file));
	if (said !== "") console.log(said);
	if (ran.status !== 0) return fail(`${file} failed, so there is no picture`);

	// A map kept in Studio keeps its Lighting there too.
	const lighting = gameSettings(root).managed === "full" ? ["--lighting-from", path.join("build", "game.rbxl")] : [];
	const drawn = spawn.sync("r-object", drawArgs(out, asked, lighting, from), {
		encoding: "utf8",
		env,
		maxBuffer: MOST_OUTPUT,
	});
	if (drawn.status !== 0) return fail(drawn.stderr || drawn.stdout || String(drawn.error?.message));
	if (/"framed": ?null/.test(drawn.stdout))
		return fail(`${file} left nothing in the Workspace to draw: parent what it builds to \`workspace\`, or return it`);
	const one = asked.moments === undefined && asked.view !== undefined ? `${asked.view}.png` : "sheet.png";
	if (asked.moments === undefined && asked.view === undefined) {
		const pictures = SIDES.map((side) => readPng(fs.readFileSync(path.join(out, `${side}.png`))));
		fs.writeFileSync(path.join(out, one), writePng(contactSheet(pictures)));
	}
	const what =
		asked.moments !== undefined
			? `${asked.moments} moments over ${asked.seconds} s; each by itself is in ${fromGameRoot(path.join(out, "frames"))}`
			: asked.view === undefined
				? `${SIDES.join(", ")}, in rows; each by itself is beside it`
				: `after ${asked.seconds} s`;
	console.log(`Picture (open it): ${fromGameRoot(path.join(out, one))}  ${what}`);
	if (built === undefined)
		console.log(
			`The script was still running after ${asked.seconds} s, so the map is drawn too: give it more --seconds, or put its loop in task.spawn.`,
		);
	const missing = worthTelling(missingOf(drawn.stdout)).slice(0, 5);
	if (missing.length > 0)
		console.log(`Not drawn (Studio shows them):\n${missing.map((line) => `  ${line}`).join("\n")}`);
}
