// Brings a place on Roblox, or a copy of one saved from Studio, into world/: `mise run world:pull`, in
// the place's folder. The merge is `mise run save`'s (world-merge.ts), with a commit as the base.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import util from "node:util";
import spawn from "cross-spawn";
import { worldDirs } from "../lib/rojo-project.ts";
import { type Outcome, realRun, syncStale, worldAt } from "./world-merge.ts";
import {
	compareWorld,
	duplicateMessage,
	forgeConfig,
	lockSharedWorld,
	lostList,
	runAfter,
	scanIsOff,
	settingsMessage,
	unlockSharedWorld,
	unmapped,
	unmappedList,
} from "./world-session.ts";
import { keepNotation } from "./world-tidy.ts";

const API = "https://apis.roblox.com/asset-delivery-api/v1/assetId";
const KEY = "ROBLOX_ASSET_DELIVERY_API_KEY";
const PULLED = ".forge/pulled";
const BUILT = ".forge/pulled-built.rbxl";

export interface Request {
	/** A place's ID, or the path of a place file. */
	from: string;
	version?: string;
	base: string;
}

export function parsePullArgs(args: string[]): Request {
	const { values, positionals } = util.parseArgs({
		args,
		allowPositionals: true,
		options: { version: { type: "string" }, base: { type: "string" } },
	});
	const [from] = positionals;
	if (from === undefined || positionals.length > 1) {
		throw new Error("Give one place: its ID on Roblox, or a place file saved from Studio.");
	}
	const { version } = values;
	if (version !== undefined && !/^\d+$/.test(version)) {
		throw new Error(`--version takes the number of a version in the place's Version History, not ${version}.`);
	}
	if (version !== undefined && !/^\d+$/.test(from))
		throw new Error("--version goes with a place's ID, not with a file.");
	return { from, version, base: values.base ?? "HEAD" };
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

function refusal(status: number, place: string): string {
	if (status === 401) return `Roblox doesn't know ${KEY}: is it whole, and not expired?`;
	if (status === 403) {
		return `${KEY} can't read place ${place}. It needs legacy-asset:manage, on the account that owns the place. Or save a copy from Studio, and give its path instead of the ID.`;
	}
	if (status === 404) return `Roblox has no place ${place}, or not that version of it.`;
	return `Roblox didn't send place ${place} (${status}).`;
}

/** Downloads a place through Open Cloud, which answers with a link to the file. */
export async function downloadPlace(
	place: string,
	version: string | undefined,
	key: string,
	get: Fetch = fetch,
): Promise<Buffer> {
	if (key === "") {
		throw new Error(
			`Downloading a place needs ${KEY} in .env (\`mise run doc keys\`). Without a key: save a copy of the place from Studio, and give its path instead of the ID.`,
		);
	}
	const answer = await get(`${API}/${place}${version === undefined ? "" : `/version/${version}`}`, {
		headers: { "x-api-key": key },
	});
	if (!answer.ok) throw new Error(refusal(answer.status, place));
	const { location } = (await answer.json()) as { location?: string };
	if (location === undefined) throw new Error(refusal(403, place));
	// The link is signed, and to another host, so the key stays out of this request.
	const file = await get(location);
	if (!file.ok) throw new Error(`Roblox's link to place ${place} didn't work (${file.status}): try again.`);
	const bytes = Buffer.from(await file.arrayBuffer());
	if (!isPlace(bytes)) throw new Error(`What Roblox sent for ${place} isn't a place: is it the place's ID?`);
	return bytes;
}

/** When Roblox last saw the place change; undefined when it doesn't say, since only a warning needs it. */
export async function placeChanged(place: string, key: string, get: Fetch = fetch): Promise<Date | undefined> {
	const read = async (url: string) => {
		const answer = await get(url, { headers: { "x-api-key": key }, signal: AbortSignal.timeout(10_000) });
		return answer.ok ? ((await answer.json()) as Record<string, unknown>) : {};
	};
	try {
		const { universeId } = await read(`https://apis.roblox.com/universes/v1/places/${place}/universe`);
		if (universeId === undefined || universeId === null) return undefined;
		const { updateTime } = await read(`https://apis.roblox.com/cloud/v2/universes/${universeId}/places/${place}`);
		const changed = new Date(String(updateTime));
		return Number.isNaN(changed.getTime()) ? undefined : changed;
	} catch {
		return undefined;
	}
}

const COMMITS_SHOWN = 5;

/** The warning when commits (as `git log --format=%cI%x09%h%x20%s` lists them) changed world/ after the place last changed. */
export function olderPlace(changed: Date, log: string): string | undefined {
	const newer = log
		.split("\n")
		.map((line) => line.split("\t"))
		.filter(([at = ""]) => new Date(at) > changed)
		.map(([, ...commit]) => `  ${commit.join("\t")}`);
	if (newer.length === 0) return undefined;
	const shown = newer.slice(0, COMMITS_SHOWN);
	if (newer.length > shown.length) shown.push(`  and ${newer.length - shown.length} more`);
	return [
		`The place last changed on ${changed.toISOString().slice(0, 16).replace("T", " ")} UTC, before these commits changed world/:`,
		...shown,
		"So this pull probably undid their work. To keep it, undo the pull with git and pull again with --base <commit>, the commit the place came from.",
	].join("\n");
}

const isPlace = (bytes: Buffer) => bytes.subarray(0, 7).toString("latin1") === "<roblox";

function git(...args: string[]): string | undefined {
	const result = realRun("git", args);
	return result.status === 0 ? result.stdout.trim() : undefined;
}

function requireCommit(base: string) {
	if (git("rev-parse", "--show-toplevel") === undefined) {
		throw new Error("This folder isn't in a git repository, which shows what a pull changed and can undo it.");
	}
	const commit = git("rev-parse", "--verify", "--quiet", "--end-of-options", `${base}^{commit}`);
	if (commit !== undefined) return;
	throw new Error(
		base === "HEAD" ? "Commit the game first: a pull starts from the last commit." : `There is no commit ${base} here.`,
	);
}

function requireCommitted(dirs: string[]) {
	const changed = git("status", "--porcelain", "--untracked-files=all", "--", ...dirs);
	if (changed === "") return;
	throw new Error(
		`world/ has changes that aren't committed:\n${changed}\nCommit them first, so that git shows what the pull changed and can undo it.`,
	);
}

/** What the scan found that stays behind. The place on Roblox keeps it, so it doesn't stop the pull. */
function reportLeftOut(found: string[]) {
	const settings = found.filter((line) => line.startsWith("setting\t"));
	const content = found.filter((line) => !settings.includes(line));
	if (content.length > 0) {
		console.log(
			[
				"Left out, since neither world/ nor the code maps it (scripts come from src/):",
				...unmappedList(content),
				"To bring some of it in, move it in the place under a mapped folder (ReplicatedStorage.Assets, ServerStorage, StarterGui, ...), or map its service in world/default.project.json. Then commit and pull again.",
			].join("\n"),
		);
	}
	if (settings.length > 0) console.log(settingsMessage(settings).replace("sync again", "commit and pull again"));
}

function reportLost(lines: string[]) {
	const lost = lostList(lines);
	if (lost.length > 0) {
		console.log(
			[
				"The files don't hold everything the place has. In a place built from them:",
				...lost,
				"The place itself still has it all. Make each of these another way there and pull again, or tell the user what is lost.",
			].join("\n"),
		);
	}
	const unchecked = lines.find((line) => line.startsWith("unchecked\t"))?.split("\t");
	if (unchecked !== undefined) {
		console.log(
			`The map is large, so the properties of ${unchecked[1]} of its ${unchecked[2]} instances were compared.`,
		);
	}
}

function reportMerge(outcome: Outcome, base: string) {
	for (const note of outcome.kept) console.log(`Kept ${note}`);
	if (outcome.conflicts.length === 0) return;
	console.log(
		[
			`Conflicts, where both the place and this branch changed something since ${base}:`,
			...outcome.conflicts.map(({ file, steps }) => `  ${file}: ${steps}`),
			"The rest is in world/. Resolve these, run `mise run check` and commit.",
		].join("\n"),
	);
}

function build(rojo: string, project: string) {
	const run = spawn.sync(rojo, ["build", project, "--output", BUILT], { encoding: "utf8" });
	if (run.status !== 0) {
		throw new Error(`What Rojo wrote doesn't build:\n${(run.stderr || run.error?.message || "").trim()}`);
	}
}

/** Merges a place file into world/; false when a conflict or a problem in the map waits for someone. */
function pull(place: string, base: string): boolean {
	const dirs = worldDirs();
	const tree = worldAt(base, dirs);
	if (tree === undefined) throw new Error(`${base} has no world/: give a commit that has the map in files.`);
	const found = unmapped(place);
	const repeated = found.filter((line) => line.startsWith("duplicate\t"));
	if (repeated.length > 0) throw new Error(duplicateMessage(repeated).replace("then sync again", "then pull again"));
	reportLeftOut(found);

	const { rojo, project, after } = forgeConfig();
	keepNotation(dirs);
	const outcome = syncStale({
		worlds: dirs,
		from: process.cwd(),
		base: tree,
		project,
		place,
		rojo,
		sides: { ours: "this branch", theirs: "the place" },
		written: (copy) => {
			build(rojo, copy);
			if (!scanIsOff()) reportLost(compareWorld(place, BUILT, copy));
		},
	});
	runAfter(after);
	reportMerge(outcome, base);
	build(rojo, project);
	const changes = spawnSync(process.execPath, [path.join(import.meta.dirname, "world-changes.ts"), BUILT], {
		stdio: "inherit",
	});
	return outcome.conflicts.length === 0 && changes.status === 0;
}

async function main() {
	const request = parsePullArgs(process.argv.slice(2));
	requireCommit(request.base);
	requireCommitted(worldDirs());
	const isId = /^\d+$/.test(request.from);
	const file = path.resolve(process.env.ROOT ?? process.cwd(), request.from);
	if (!isId && !fs.existsSync(file)) {
		throw new Error(`${request.from} is neither a place's ID nor a file.`);
	}
	const bytes = isId
		? await downloadPlace(request.from, request.version, process.env[KEY] ?? "")
		: fs.readFileSync(file);
	if (!isPlace(bytes)) throw new Error(`${request.from} isn't a place file (.rbxl or .rbxlx).`);
	// The binary format goes on with "!" where the XML one goes on with its attributes.
	const place = `${PULLED}${bytes[7] === 0x21 ? ".rbxl" : ".rbxlx"}`;
	fs.mkdirSync(path.dirname(place), { recursive: true });
	fs.writeFileSync(place, bytes);
	lockSharedWorld();
	try {
		if (!pull(place, request.base)) process.exitCode = 1;
		const replaced = isId && request.version === undefined && request.base === "HEAD";
		if (replaced && git("status", "--porcelain", "--", ...worldDirs()) !== "") {
			const changed = await placeChanged(request.from, process.env[KEY] ?? "");
			const log = git("log", "--format=%cI%x09%h%x20%s", "--", ...worldDirs()) ?? "";
			const warning = changed === undefined ? undefined : olderPlace(changed, log);
			if (warning !== undefined) console.log(warning);
		}
	} finally {
		unlockSharedWorld();
		for (const left of [place, BUILT]) fs.rmSync(left, { force: true });
	}
}

if (import.meta.main) {
	await main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	});
}
