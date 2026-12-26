// Brings a place on Roblox, or a copy of one saved from Studio, into world/: `mise run world:pull`, in
// the place's folder. The merge is `mise run save`'s (world-merge.ts). Its base is the place as the last
// pull saw it, which world-pulls.ts keeps.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import util from "node:util";
import spawn from "cross-spawn";
import { worldDirs } from "../lib/rojo-project.ts";
import {
	type Copies,
	filesAbove,
	isObject,
	type Json,
	listFiles,
	type Outcome,
	openConflicts,
	realRun,
	restoreWorld,
	syncStale,
	worldAt,
} from "./world-merge.ts";
import {
	allPulls,
	baseOfFirst,
	forget,
	PULLS,
	type Pulled,
	readPull,
	remember,
	sourcesOf,
	writeBase,
} from "./world-pulls.ts";
import {
	compareWorld,
	duplicateMessage,
	forgeConfig,
	type Groups,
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
const NODES = ".forge/pulled-nodes.json";

const HELP = `mise run world:pull [place] [<link, ID or file>] [options]

Brings a map built on Roblox into world/.

  mise run world:pull https://www.roblox.com/games/123456/My-Map
  mise run world:pull 123456       the same, by the place's ID
  mise run world:pull map.rbxl     a copy saved from Studio, which needs no key
  mise run world:pull              every place pulled before, for what changed there since
  mise run world:pull lobby 123456 in a multi-place game, whose map it is

The first pull of a place adds and updates, and leaves what the place doesn't have. Later pulls bring in only what
changed there since, what was deleted there too.

  --base <commit>     the commit the place was published from, for a first pull that merges with what changed since
  --version <number>  that version from the place's Version History, not the newest
  --forget            stop pulling from this place`;

export interface Request {
	/** A place's ID, or the path of a place file; undefined for every place pulled before. */
	from?: string;
	version?: string;
	base?: string;
	forget: boolean;
	help: boolean;
}

export const isId = (from: string) => /^\d+$/.test(from);

/** The place's ID in a link to it, on roblox.com or the Creator Dashboard; anything else as it was given. */
export function placeIn(from: string): string {
	if (!/^(https?:\/\/)?([\w-]+\.)*roblox\.com\//i.test(from)) return from;
	const id = /\/(?:games|places)\/(\d+)|[?&]placeId=(\d+)/i.exec(from);
	if (id === null) {
		throw new Error(
			`${from} isn't a link to a place: open the place itself, whose link has /games/ or /places/ and a number.`,
		);
	}
	return (id[1] ?? id[2]) as string;
}

export function parsePullArgs(args: string[]): Request {
	const { values, positionals } = util.parseArgs({
		args,
		allowPositionals: true,
		options: {
			version: { type: "string" },
			base: { type: "string" },
			forget: { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
	});
	if (positionals.length > 1) throw new Error("Give one place: its link or ID, or a place file saved from Studio.");
	const from = positionals[0] === undefined ? undefined : placeIn(positionals[0]);
	const { version, base, forget, help } = values;
	if (version !== undefined && !/^\d+$/.test(version)) {
		throw new Error(`--version takes the number of a version in the place's Version History, not ${version}.`);
	}
	if ((version !== undefined || forget) && (from === undefined || !isId(from))) {
		throw new Error(`${forget ? "--forget" : "--version"} goes with a place's link or ID.`);
	}
	if (base !== undefined && from === undefined)
		throw new Error("--base goes with the place that came from that commit.");
	return { from, version, base, forget, help };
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
		"Where the two differ, this first pull took the place's version. To keep their work, undo the pull and pull again with --base <commit>, the commit the place came from.",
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

/** The record of pulls too: undone in world/ but not there, a pull's edits would count as already taken. */
function requireCommitted(dirs: string[]) {
	const changed = git("status", "--porcelain", "--untracked-files=all", "--", ...dirs);
	if (changed === "") return;
	throw new Error(
		`The map has changes that aren't committed:\n${changed}\nCommit them first, so that git shows what the pull changed and can undo it.`,
	);
}

function requireResolved(top: string) {
	const open = openConflicts(top);
	if (open.length === 0) return;
	throw new Error(
		`Conflicts of an earlier merge aren't resolved, and this pull could lose what they hold:\n${open.map((file) => `  ${file}`).join("\n")}\nTake what you want of each from its folder in .rbxmerge/, delete that folder, and commit.`,
	);
}

/** The record holds one of the game's places for each place on Roblox. */
function requireSamePlace(root: string, id: string) {
	const into = readPull(root, id)?.into;
	if (into === undefined || into === placeDir(root)) return;
	throw new Error(
		`Place ${id} was pulled into ${into} before. To pull it here from now on, first \`mise run world:pull ${path.basename(into)} ${id} --forget\`, and commit.`,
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
				"To bring some of it in, move it in the place under a mapped folder (ReplicatedStorage.Assets, ServerStorage, StarterGui, ...), or map its service in world/default.project.json. Then pull again.",
			].join("\n"),
		);
	}
	if (settings.length > 0) console.log(settingsMessage(settings).replace("sync again", "pull again"));
}

function reportGrouped(lines: string[]) {
	if (lines.length === 0) return;
	const groups = lines.map((line) => line.split("\t"));
	console.log(
		[
			"Repeated names directly in a service can't be files of their own, so world/ has these in a Folder:",
			...groups.map(([, group, count, name]) => `  ${group} (${count} named ${name})`),
			"The place stays as it is. Code that finds one of them by its path needs the new one.",
		].join("\n"),
	);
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

function reportMerge(outcome: Outcome) {
	for (const note of outcome.kept) console.log(`Kept ${note}`);
	if (outcome.conflicts.length === 0) return;
	console.log(
		[
			"Conflicts, where both the place and this branch changed the same thing:",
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

const KEPT_SHOWN = 10;

function reportKept(files: string[]) {
	if (files.length === 0) return;
	const shown = files.slice(0, KEPT_SHOWN).map((file) => `  ${file}`);
	if (files.length > shown.length) shown.push(`  and ${files.length - shown.length} more`);
	console.log(["The place doesn't have these, so they stay. Delete what is no longer wanted:", ...shown].join("\n"));
}

interface Source {
	/** The place file on this disk. */
	file: string;
	/** Its ID, when it came from Roblox. */
	id?: string;
	/** A commit to merge from. */
	base?: string;
}

/** The instances a world's project file and those it leads to name, as their names from the service down. */
export function namedNodes(file: string, at: string[] = []): string[][] {
	const walk = (node: Json, names: string[]): string[][] => {
		if (!isObject(node)) return [];
		const to = typeof node.$path === "string" ? path.join(path.dirname(file), node.$path) : "";
		return [
			...(names.length > at.length ? [names] : []),
			...(to.endsWith(".project.json") ? namedNodes(to, names) : []),
			...Object.entries(node).flatMap(([name, child]) => (name.startsWith("$") ? [] : walk(child, [...names, name]))),
		];
	};
	return walk((JSON.parse(fs.readFileSync(file, "utf8")) as { tree?: Json }).tree, at);
}

const groupsAmong = (files: Iterable<string>) =>
	[...files]
		.filter((name) => /group\d*\.rbxm$/i.test(name))
		.map((name) => name.toLowerCase().slice(0, -".rbxm".length).split("/").slice(-2).join("/"));

/**
 * A place keeps the names its groups had. It gets none of another's, whose `PartGroup` it would replace. A
 * file may be a later copy of one pulled before, so it does replace what no recorded place has.
 */
function groupsFor(root: string, dirs: string[], { id, base }: Source): Groups {
	const pulls = allPulls(root);
	const own = id === undefined ? [] : groupsAmong(pulls.get(id)?.blobs.keys() ?? []);
	const others = [...pulls].filter(([other]) => other !== id).flatMap(([, known]) => groupsAmong(known.blobs.keys()));
	const here = id === undefined || base !== undefined ? [] : dirs.flatMap((dir) => groupsAmong(listFiles(dir).keys()));
	return { own, taken: [...others, ...here].filter((name) => !own.includes(name)) };
}

/** Fills in what world/'s project files name and the place lacks (world-complete.luau). */
function complete(file: string, rojo: string, project: string) {
	build(rojo, project);
	fs.writeFileSync(NODES, JSON.stringify(namedNodes(project)));
	const run = spawnSync("lune", ["run", path.join(import.meta.dirname, "world-complete"), file, BUILT, NODES], {
		encoding: "utf8",
	});
	if (run.status !== 0) throw new Error(`Couldn't read the place: ${run.error?.message ?? run.stderr.trim()}`);
}

/** Merges a place file into world/; false when it left a conflict. A problem in the map only sets the exit code. */
function pull({ file, id, base }: Source, root: string): boolean {
	const dirs = worldDirs();
	const tree = base === undefined ? undefined : worldAt(base, dirs);
	if (base !== undefined && tree === undefined) {
		throw new Error(`${base} has no world/: give a commit that has the map in files.`);
	}
	const known = id === undefined ? undefined : readPull(root, id);
	const { rojo, project, after } = forgeConfig();
	complete(file, rojo, project);
	const found = unmapped(file, groupsFor(root, dirs, { file, id, base }));
	const repeated = found.filter((line) => line.startsWith("duplicate\t"));
	if (repeated.length > 0) throw new Error(duplicateMessage(repeated).replace("then sync again", "then pull again"));
	const grouped = found.filter((line) => line.startsWith("grouped\t"));
	reportGrouped(grouped);
	reportLeftOut(found.filter((line) => !grouped.includes(line)));

	const nameOf = (world: string, name: string) => path.relative(root, path.join(world, name)).replaceAll("\\", "/");
	const pulled: Pulled = new Map();
	const kept: string[] = [];
	const fillBase = ({ world, current, studio, base: into }: Copies) => {
		const [ours, theirs] = [listFiles(current), listFiles(studio)];
		for (const [name, content] of theirs) if (!name.endsWith(".gitkeep")) pulled.set(nameOf(world, name), content);
		if (tree !== undefined) {
			const at = fs.mkdtempSync(path.join(os.tmpdir(), "world-pull-"));
			try {
				fs.cpSync(restoreWorld(tree, world, at), into, { recursive: true });
			} finally {
				fs.rmSync(at, { recursive: true, force: true });
			}
		} else if (known !== undefined) {
			writeBase({ known, ours, theirs, nameOf: (name) => nameOf(world, name), into });
		} else {
			baseOfFirst(ours, theirs, into);
			for (const name of ours.keys()) {
				const gone = !theirs.has(name) && !name.endsWith(".gitkeep");
				if (gone && !filesAbove(name).some((file) => theirs.has(file))) kept.push(nameOf(world, name));
			}
		}
	};
	keepNotation(dirs);
	const outcome = syncStale({
		worlds: dirs,
		from: process.cwd(),
		base: fillBase,
		project,
		place: file,
		rojo,
		sides: { ours: "this branch", theirs: "the place" },
		written: (copy) => {
			build(rojo, copy);
			if (!scanIsOff()) reportLost(compareWorld(file, BUILT, copy));
		},
	});
	runAfter(after);
	if (id !== undefined) remember(root, id, placeDir(root), pulled);
	reportKept(kept);
	reportMerge(outcome);
	build(rojo, project);
	const changes = spawnSync(process.execPath, [path.join(import.meta.dirname, "world-changes.ts"), BUILT], {
		stdio: "inherit",
	});
	if (changes.status !== 0) process.exitCode = 1;
	return outcome.conflicts.length === 0;
}

const placeDir = (root: string) => path.relative(root, process.cwd()).replaceAll("\\", "/") || ".";

async function pullFrom(from: string, request: Request, root: string): Promise<boolean> {
	const id = isId(from) ? from : undefined;
	const given = path.resolve(root, from);
	if (id === undefined && !fs.existsSync(given)) throw new Error(`${from} is neither a place's link or ID nor a file.`);
	const key = process.env[KEY] ?? "";
	const bytes = id === undefined ? fs.readFileSync(given) : await downloadPlace(id, request.version, key);
	if (!isPlace(bytes)) throw new Error(`${from} isn't a place file (.rbxl or .rbxlx).`);
	const first = id !== undefined && request.base === undefined && readPull(root, id) === undefined;
	// The binary format goes on with "!" where the XML one goes on with its attributes.
	const file = `${PULLED}${bytes[7] === 0x21 ? ".rbxl" : ".rbxlx"}`;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, bytes);
	try {
		const done = pull({ file, id, base: request.base }, root);
		if (first && request.version === undefined && git("status", "--porcelain", "--", ...worldDirs()) !== "") {
			const changed = await placeChanged(from, key);
			const log = git("log", "--format=%cI%x09%h%x20%s", "--", ...worldDirs()) ?? "";
			const warning = changed === undefined ? undefined : olderPlace(changed, log);
			if (warning !== undefined) console.log(warning);
		}
		return done;
	} finally {
		for (const left of [file, BUILT, NODES]) fs.rmSync(left, { force: true });
	}
}

async function main() {
	const request = parsePullArgs(process.argv.slice(2));
	if (request.help) {
		console.log(HELP);
		return;
	}
	const root = path.resolve(process.env.ROOT ?? process.cwd());
	if (request.forget) {
		const known = forget(root, request.from as string);
		console.log(
			known ? `Forgot place ${request.from}. Its map stays in world/.` : `Place ${request.from} was never pulled.`,
		);
		return;
	}
	const sources = request.from === undefined ? sourcesOf(root, placeDir(root)) : [request.from];
	if (sources.length === 0) {
		throw new Error("No place was pulled yet. Give its link or ID, or a .rbxl file: mise run world:pull --help.");
	}
	requireCommit("HEAD");
	if (request.base !== undefined) requireCommit(request.base);
	const paths = [...worldDirs(), path.join(root, PULLS)];
	requireCommitted(paths);
	const top = git("rev-parse", "--show-toplevel") ?? root;
	requireResolved(top);
	for (const from of sources) if (isId(from)) requireSamePlace(root, from);
	lockSharedWorld();
	try {
		for (const from of sources) {
			if (isId(from)) console.log(`Pulling https://www.roblox.com/games/${from}`);
			if (await pullFrom(from, request, root)) continue;
			process.exitCode = 1;
			const rest = sources.slice(sources.indexOf(from) + 1);
			if (rest.length > 0)
				console.log(`Not pulled yet: ${rest.join(", ")}. Resolve the conflicts, commit, and pull again.`);
			break;
		}
	} finally {
		unlockSharedWorld();
	}
	if (git("status", "--porcelain", "--", ...paths) !== "") {
		const named = (dir: string) => path.relative(root, dir).replaceAll("\\", "/");
		// Git refuses a path that neither it nor the disk knows, as the record is after only a file was pulled.
		const where = paths
			.filter((dir) => fs.existsSync(dir) || git("ls-files", "--", dir) !== "")
			.map(named)
			.join(" ");
		const stashes =
			openConflicts(top).length > 0
				? ` && git clean -fdxq ${git("-C", root, "rev-parse", "--show-cdup")}.rbxmerge`
				: "";
		console.log(`To undo all of it: git add ${where} && git restore --staged --worktree ${where}${stashes}`);
	}
}

if (import.meta.main) {
	await main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	});
}
