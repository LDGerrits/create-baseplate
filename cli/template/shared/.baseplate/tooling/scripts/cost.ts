// `mise run cost [--try <finding or file>]`: what the map costs a phone to draw, by r-object: the objects that
// cost most and what would cut them. It looks from the densest spots of the map, four ways each, and a
// later run looks from the same spots, so the two compare. `--try` applies a finding, or edits from a
// file, to a copy in memory and shows what that saves and how the picture changes. The numbers are
// r-object's estimates for a phone at its lowest graphics quality.
import fs from "node:fs";
import path from "node:path";
import spawn from "cross-spawn";
import { fromGameRoot } from "../lib/game.ts";
import { studioDefaults } from "./studio.ts";

const OUT = path.join("build", "cost");
const TRY = path.join("build", "cost-try");
const SPOTS = 3;
const SHOWN = 8;
/** Less than this is noise, by r-object's own docs, and no reader needs it. */
const WORTH_MS = 0.01;

interface Work {
	ms: number;
	draws: number;
	triangles: number;
}
interface Finding {
	title: string;
	saving: { meanMs: number; worstView: string };
	/** `none` changes no picture, `unseen` nothing these views show, `changes` something they do. */
	look: "none" | "unseen" | "changes";
	edit: object;
}
export interface Analysis {
	mean: Work & { parts: number };
	worst: { view: string; work: Work };
	topInstances: { id: string; class: string; mean: Work }[];
	findings: Finding[];
	budget: { limits: { draws: number; triangles: number; ms: number }; viewsOver: number; views: number } | null;
}
export interface Trial {
	mean: { before: Work; after: Work };
	worstLook?: { view: string; changed: number } | null;
}

export function costArgs(
	place: string,
	out: string,
	viewsFrom: string | undefined,
	trial?: { edits: string; views: string[] },
): string[] {
	return [
		"cost",
		place,
		...(viewsFrom === undefined ? ["--sweep", String(SPOTS)] : ["--camera-from", viewsFrom]),
		...(trial === undefined ? [] : ["--views", trial.views.join(",")]),
		"--preset",
		"phone",
		"--budget",
		"phone",
		"--no-images",
		...(trial === undefined ? [] : ["--edits", trial.edits, "--look"]),
		"--out",
		out,
	];
}

const work = ({ ms, draws, triangles }: Work) =>
	`${ms.toFixed(2)} ms, ${Math.round(draws)} draw calls, ${Math.round(triangles)} triangles`;

const LOOKS = {
	none: "looks the same",
	unseen: "changes nothing these views show",
	changes: "changes how it looks",
};

export function report(now: Analysis, before: Analysis | undefined): string {
	const lines = [
		"Drawing one frame of the map on a phone, estimated:",
		`  on average  ${work(now.mean)}`,
		`  at worst    ${work(now.worst.work)} (view ${now.worst.view})`,
	];
	if (before !== undefined) lines.push(`  last time   ${work(before.mean)}, on average`);
	if (now.budget !== null) {
		const { limits, viewsOver, views } = now.budget;
		lines.push(
			`${viewsOver} of ${views} views are over a phone's budget (${limits.ms} ms, ${limits.draws} draw calls, ${limits.triangles} triangles).`,
		);
	}
	lines.push("Costs most, on average:");
	for (const { id, class: className, mean } of now.topInstances.slice(0, SHOWN)) {
		lines.push(`  ${mean.ms.toFixed(2)} ms  ${id} (${className})`);
	}
	const findings = now.findings.filter(({ saving }) => saving.meanMs >= WORTH_MS);
	if (findings.length === 0) lines.push("r-object found nothing that would cut it much.");
	else {
		lines.push("What would cut it (`mise run cost --try <number>` shows one):");
		findings.slice(0, SHOWN).forEach(({ title, saving, look }, index) => {
			lines.push(`  ${index + 1}. saves ${saving.meanMs.toFixed(2)} ms, ${LOOKS[look]}: ${title}`);
		});
		if (findings.length > SHOWN)
			lines.push(`  and ${findings.length - SHOWN} more, in ${fromGameRoot(OUT)}/analysis.json`);
	}
	return lines.join("\n");
}

export function trialReport({ mean, worstLook }: Trial, pictures: string[]): string {
	const lines = ["In the views it matters most in:", `  before  ${work(mean.before)}`, `  after   ${work(mean.after)}`];
	if (worstLook != null) {
		lines.push(
			`The picture changes by ${(worstLook.changed * 100).toFixed(1)} % where it changes most (${worstLook.view}).`,
		);
	}
	if (pictures.length > 0) {
		lines.push("Before, after and the difference (open these):", ...pictures.map((file) => `  ${fromGameRoot(file)}`));
	}
	return [...lines, "Nothing in the game changed: make the change in Studio to keep it."].join("\n");
}

/**
 * What a `--try` asks for: a finding by its number, as the edits to try, or a file of r-object's edits. With it, the
 * views to try it in: the map's worst, and the one the finding saves most in. Every view would take minutes.
 */
export function trialFor(asked: string, { findings, worst }: Analysis): { edits: object | string; views: string[] } {
	if (!/^\d+$/.test(asked)) return { edits: asked, views: [worst.view] };
	const finding = findings[Number(asked) - 1];
	if (finding === undefined) throw new Error(`The last \`mise run cost\` has no finding ${asked}.`);
	return {
		edits: { schema: "r-object-edits/1", trials: [{ name: "try", edits: [finding.edit] }] },
		views: [...new Set([finding.saving.worstView, worst.view])],
	};
}

const read = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

function run(args: string[]) {
	const content = process.env.R_OBJECT_ROBLOX_CONTENT ?? studioDefaults().R_OBJECT_ROBLOX_CONTENT;
	const env = content === undefined ? process.env : { ...process.env, R_OBJECT_ROBLOX_CONTENT: content };
	const cost = spawn.sync("r-object", args, { encoding: "utf8", env, maxBuffer: 256 * 1024 * 1024 });
	if (cost.status !== 0) fail(cost.stderr || cost.stdout || (cost.error?.message ?? "r-object failed"));
}

function tryEdits(place: string, asked: string) {
	const analysis = path.join(OUT, "analysis.json");
	if (!fs.existsSync(analysis)) fail("Run `mise run cost` first: it finds what to try, and where to look from.");
	let edits: object | string;
	let views: string[];
	try {
		({ edits, views } = trialFor(asked, read<Analysis>(analysis)));
	} catch (error) {
		return fail((error as Error).message);
	}
	fs.rmSync(TRY, { recursive: true, force: true });
	fs.mkdirSync(TRY, { recursive: true });
	const file = typeof edits === "string" ? path.resolve(process.env.ROOT ?? ".", edits) : path.join(TRY, "edits.json");
	if (typeof edits !== "string") fs.writeFileSync(file, JSON.stringify(edits));
	run(costArgs(place, TRY, OUT, { edits: file, views }));
	for (const trial of read<{ trials: (Trial & { name: string })[] }>(path.join(TRY, "whatif.json")).trials) {
		const look = path.join(TRY, "look", trial.name);
		const pictures = fs.existsSync(look)
			? fs
					.readdirSync(look)
					.filter((name) => name.startsWith(`${trial.worstLook?.view}.crop`))
					.sort()
					.map((name) => path.join(look, name))
			: [];
		if (trial.name !== "try") console.log(`${trial.name}:`);
		console.log(trialReport(trial, pictures));
	}
}

if (import.meta.main) {
	const place = path.join("build", "game.rbxl");
	if (!fs.existsSync(place)) fail(`${place} is missing: \`mise run cost\` builds it first, so run it through mise.`);
	const asked = process.argv[2] ?? "";
	if (asked !== "") tryEdits(place, asked);
	else {
		const fresh = `${OUT}.new`;
		const last = path.join(OUT, "analysis.json");
		const before = fs.existsSync(last) ? read<Analysis>(last) : undefined;
		fs.rmSync(fresh, { recursive: true, force: true });
		run(costArgs(place, fresh, before === undefined ? undefined : OUT));
		console.log(report(read<Analysis>(path.join(fresh, "analysis.json")), before));
		if (before !== undefined) {
			console.log(
				`It looked from the last run's views: delete ${fromGameRoot(OUT)} to choose them again after the map has grown.`,
			);
		}
		fs.rmSync(OUT, { recursive: true, force: true });
		fs.renameSync(fresh, OUT);
	}
}
