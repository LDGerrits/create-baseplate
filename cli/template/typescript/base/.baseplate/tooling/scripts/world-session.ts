// Keeps a Studio session from losing or reverting work in world/. rbx-forge runs it as hooks (see
// rbx-forge.config.ts), in the place's folder:
//
//   open          before forge builds the place (.baseplate/tooling/scripts/world-place.ts): syncs back what Studio saved and `mise run
//                 sync` didn't, so the rebuild doesn't throw it away
//   built         after a build: records which world/ the place was built from
//   before-syncback  before every syncback: when world/ changed since that build (a pull or a
//                 branch switch), merges Studio's edits into it (.baseplate/tooling/scripts/world-merge.ts) and sets
//                 the merged world aside; refuses when the place holds content that no project
//                 file maps, which syncback would drop
//   after-syncback   first after a syncback: puts a merged world back, since forge's own syncback
//                 wrote Studio's older copy over it
//   synced        after a syncback: records the new state
//   report        prints what the last sync merged, once (`mise run sync` runs it)
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { folderEntries, worldDirs } from "./rojo-project.ts";
import { type Conflict, describe, isOpen, snapshotWorld, syncStale } from "./world-merge.ts";
import { worldPlace } from "./world-place.ts";

const PLACE = worldPlace();
const STAMP = ".forge/world-stamp.json";
const MAP = ".forge/world-map.json";
const MERGED = ".forge/world-merged";
/** Studio's side of each conflict, which a merge after the conflict is resolved starts from. */
const SETTLED = ".forge/world-settled";
/** How long a multi-place game's shared-world lock holds before another place may take it. */
const LOCK_MS = 120_000;

interface Stamp {
	/** The hash of world/ the place was built from, or synced into. */
	world?: string;
	/** A git tree of world/ then, which a stale syncback restores to see what Studio changed. */
	base?: string;
	/** The place file's modification time then. */
	place?: number;
	/** A build is about to start: when, and the hash of world/ then. */
	pending?: { at: number; world: string; base?: string };
	/** Files a merge left in conflict, until they are resolved. */
	conflicts?: Conflict[];
	/** A syncback is running: the place file's modification time when it began. */
	syncing?: number;
	/** This syncback merged a moved world/: the session keeps its base, so the next sync merges again. */
	merging?: boolean;
	/** What the last merge did, until `report` prints it. */
	report?: string;
}

/**
 * Who owns a node: world/ (syncback writes it), the code (Rojo serves it), or a table of children.
 * A table's `$rest` is who owns the children it doesn't name.
 */
export type Owner = "world" | "code" | { [name: string]: Owner };

/** A hash of every file under `dir`, by path and content. */
export function hashDirectory(dir: string): string {
	const hash = createHash("sha1");
	const walk = (folder: string) => {
		for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
			const file = path.join(folder, entry.name);
			if (entry.isDirectory()) {
				walk(file);
			} else {
				hash.update(`${path.relative(dir, file).replaceAll("\\", "/")}\0`);
				hash.update(fs.readFileSync(file));
				hash.update("\0");
			}
		}
	};
	if (fs.existsSync(dir)) walk(dir);
	return hash.digest("hex");
}

/** One hash of the worlds the place is built from: the same as `hashDirectory` when there is one. */
export function hashWorlds(dirs: string[] = worldDirs()): string {
	const hashes = dirs.map((dir) => hashDirectory(dir));
	return hashes.length === 1 ? (hashes[0] as string) : createHash("sha1").update(hashes.join("\0")).digest("hex");
}

/**
 * Who owns each node of game.project.json's tree: a `$path` into world/ (or the shared world, ../common/world/) is the world's, any other
 * `$path` is the code's, and a node without one holds the children it names. A code folder mounted with `$ignoreUnknownInstances`
 * owns only what it holds (the folder's entries as Rojo maps them, and the children the node names), so another instance in
 * that service, a script kept in Studio, is not the code's and the scan reports it. A world folder that also has the code
 * mounted in it (StarterPlayer, with the code on StarterPlayerScripts, which syncback ignores) owns the rest of its
 * children, and what the code mounts there is the code's alone.
 */
export function ownersOf(tree: Record<string, unknown>, entries = folderEntries): Record<string, Owner> {
	const owners: Record<string, Owner> = {};
	for (const [name, value] of Object.entries(tree)) {
		if (name.startsWith("$") || typeof value !== "object" || value === null) continue;
		const node = value as Record<string, unknown>;
		const $path = node.$path as string | { optional: string } | undefined;
		if ($path === undefined) {
			owners[name] = ownersOf(node, entries);
		} else {
			const file = typeof $path === "string" ? $path : $path.optional;
			if (/^(\.\/)?(\.\.\/common\/)?world(\/|$)/.test(file)) {
				const mounted = ownersOf(node, entries);
				owners[name] = Object.keys(mounted).length === 0 ? "world" : { ...mounted, $rest: "world" };
			} else if (node.$ignoreUnknownInstances === true) {
				const held = Object.fromEntries(
					entries(file)
						.filter((entry) => entry !== "")
						.map((entry): [string, Owner] => [entry, "code"]),
				);
				owners[name] = { ...held, ...ownersOf(node, entries) };
			} else {
				owners[name] = "code";
			}
		}
	}
	return owners;
}

const read = (): Stamp => {
	try {
		return JSON.parse(fs.readFileSync(STAMP, "utf8")) as Stamp;
	} catch {
		return {};
	}
};
const write = (stamp: Stamp) => {
	fs.mkdirSync(path.dirname(STAMP), { recursive: true });
	fs.writeFileSync(STAMP, `${JSON.stringify(stamp)}\n`);
};
const modified = () => (fs.existsSync(PLACE) ? fs.statSync(PLACE).mtimeMs : undefined);

const STALE = `world/ changed since Studio's place was built (a pull, a branch switch or an edit by hand), and syncing the place back would undo those changes. Without git here, Studio's edits can't be merged into them.
Studio's unsynced edits are in ${PLACE}. To keep them, put world/ back as it was, run \`mise run sync\`, then bring the changes in again.
To drop them instead, delete ${PLACE}; the next \`mise run dev\` or \`mise run studio:restart\` builds a place from world/.`;

/** The scan runs lune directly, never through a shell, so a path with a space reaches it whole. */

/**
 * Why a syncback must not run now, or undefined when it may. When world/ changed and the stamp
 * has a base to merge from, it is `"merge"`.
 */
export function staleness(stamp: Stamp, world: string): string | "merge" | undefined {
	if (stamp.world === undefined) {
		return `${PLACE} wasn't built by a forge session of this game (there is no ${STAMP}), so syncing it back could undo changes in world/. Delete ${PLACE}; the next \`mise run dev\` builds a place from world/.`;
	}
	if (stamp.world === world) return undefined;
	return stamp.base === undefined ? STALE : "merge";
}

/** The lines `unmapped` found, as a message that says how to keep what they name. */
export function unmappedMessage(lines: string[], shared = false): string {
	const shown = lines.slice(0, 5).map((line) => {
		const [name, className, count] = line.split("\t");
		return `  ${name} (${className}${Number(count) > 0 ? `, ${count} inside` : ""})`;
	});
	if (lines.length > shown.length) shown.push(`  and ${lines.length - shown.length} more`);
	return [
		`The saved place holds content that neither world/ nor the code maps, so syncback would drop it:`,
		...shown,
		`Move it under a mapped folder in Studio (ReplicatedStorage.Assets, ServerStorage, StarterGui, ...), or map its service in ${shared ? "world/default.project.json (or ../common/world/default.project.json, for every place)" : "world/default.project.json"}, then sync again.`,
	].join("\n");
}

/** The "duplicate" lines of the scan, as a message that says how to sync. */
export function duplicateMessage(lines: string[]): string {
	const names = lines.map((line) => {
		const [, name = "", count = "2"] = line.split("\t");
		return `  ${name} (${count} of them)`;
	});
	return [
		"Syncback writes each of these as a file named after it, so names in a world folder must be unique, and these repeat:",
		...names,
		"Rename or delete the extras in Studio (a build script that ran twice makes a second copy), or group them in a Model, then sync again.",
	].join("\n");
}

/** The folders the code is mounted from with `$ignoreUnknownInstances`, which hold only what is compiled into them. */
export function compiledMounts(tree: Record<string, unknown>): string[] {
	return Object.entries(tree).flatMap(([name, value]) => {
		if (name.startsWith("$") || typeof value !== "object" || value === null) return [];
		const node = value as Record<string, unknown>;
		const $path = node.$path as string | { optional: string } | undefined;
		const file = typeof $path === "string" ? $path : $path?.optional;
		const own =
			file !== undefined && node.$ignoreUnknownInstances === true && !/(^|\/)world(\/|$)/.test(file) ? [file] : [];
		return [...own, ...compiledMounts(node)];
	});
}

/**
 * Compiles the code when a folder the project mounts isn't there yet (`out/` in a roblox-ts game after a
 * clean checkout): the scan reads what each mounted folder holds, and an empty one would report every script
 * the code makes as unmapped.
 */
function compileMissing(tree: Record<string, unknown>) {
	if (compiledMounts(tree).every((folder) => fs.existsSync(folder))) return;
	const run = spawnSync("mise", ["run", "compile"], { encoding: "utf8", shell: process.platform === "win32" });
	if (run.status !== 0) {
		throw new Error(
			`Could not compile the code, which the sync needs to tell it from what Studio holds: ${(run.stdout + run.stderr).trim() || run.error?.message}`,
		);
	}
}

function unmapped(): string[] {
	if (process.env.BASEPLATE_NO_WORLD_SCAN !== undefined) return [];
	if (!fs.existsSync("game.project.json")) {
		throw new Error("game.project.json is missing: run `mise run generate`, then sync again.");
	}
	const game = JSON.parse(fs.readFileSync("game.project.json", "utf8")) as { tree: Record<string, unknown> };
	compileMissing(game.tree);
	fs.mkdirSync(path.dirname(MAP), { recursive: true });
	fs.writeFileSync(MAP, JSON.stringify(ownersOf(game.tree)));
	const scan = spawnSync("lune", ["run", path.join(import.meta.dirname, "world-scan"), PLACE, MAP], {
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
	});
	if (scan.status !== 0) {
		throw new Error(
			`Couldn't read ${PLACE} to see what it holds: ${scan.error?.message ?? scan.stderr.trim()}\nSet BASEPLATE_NO_WORLD_SCAN=1 to sync without that check.`,
		);
	}
	return scan.stdout.split("\n").filter((line) => line !== "");
}

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

/** What forge is set to do: the Rojo command, the project to sync into, and the hooks that follow a syncback. */
function forgeConfig(): { rojo: string; project: string; after: string[] } {
	const run = spawnSync("forge", ["config", "--json"], { encoding: "utf8", shell: process.platform === "win32" });
	const line = (run.stdout ?? "").split("\n").findLast((text) => text.includes('"config"'));
	if (run.status !== 0 || line === undefined) {
		throw new Error(`Couldn't read forge's config: ${run.error?.message ?? run.stderr?.trim()}`);
	}
	const { config } = (JSON.parse(line) as { data: { config: ForgeConfig } }).data;
	return {
		rojo: config.rojoAlias ?? "rojo",
		project: config.syncback.projectPath,
		after: (config.hooks?.syncback?.post ?? []).filter((command) => !command.includes("world-session")),
	};
}

interface ForgeConfig {
	rojoAlias?: string;
	syncback: { projectPath: string };
	hooks?: { syncback?: { post?: string[] } };
}

/**
 * Merges Studio's edits into a world/ that changed since the place was built. The stamp keeps the
 * place's base, so a later sync merges again from the same base, and what an earlier one merged is
 * no conflict. Returns what it did, and whether a conflict waits for a person.
 */
export function mergeStale(stamp: Stamp, place = modified()): { report: string; conflicted: boolean; empty?: boolean } {
	if (stamp.base === undefined) throw new Error(STALE);
	const waiting = (stamp.conflicts ?? []).filter(isOpen);
	if (waiting.length > 0) {
		const steps = waiting.map(({ file, steps }) => `  ${file}: ${steps}`).join("\n");
		return {
			report: `Conflicts from the last merge are still open, so nothing was synced:\n${steps}\nResolve them, then sync again: it merges only what Studio changed since the conflict.`,
			conflicted: true,
		};
	}
	const config = forgeConfig();
	const outcome = syncStale({
		worlds: worldDirs(),
		from: process.cwd(),
		base: stamp.base,
		project: config.project,
		place: PLACE,
		rojo: config.rojo,
		settled: SETTLED,
	});
	if (outcome.taken.length + outcome.merged.length + outcome.removed.length > 0) {
		for (const command of config.after) {
			const done = spawnSync(command, { encoding: "utf8", shell: true });
			if (done.status !== 0) {
				throw new Error(`\`${command}\` failed after the merge: ${(done.stderr || done.stdout).trim()}`);
			}
		}
	}
	write({ ...stamp, place, conflicts: outcome.conflicts });
	const conflicted = outcome.conflicts.length > 0;
	const empty = Object.values(outcome).every((list) => list.length === 0);
	return {
		empty,
		report: `${describe(outcome)}\n${
			conflicted
				? "The rest of Studio's edits are in world/ (review them with `git diff world/`). Resolve the conflicts above, then sync again, and run `mise run studio:restart` so Studio's place shows the merged world."
				: "Studio's place doesn't show the pulled changes until `mise run studio:restart`: run it soon, since each sync until then merges again."
		}`,
		conflicted,
	};
}

function mergeOrFail(stamp: Stamp, place?: number): { report: string; conflicted: boolean; empty?: boolean } {
	try {
		return mergeStale(stamp, place);
	} catch (error) {
		return release(`Couldn't merge Studio's edits into world/: ${(error as Error).message}`);
	}
}

/** Copies of the worlds, set aside while forge's own syncback writes over them. */
function setAside(dirs: string[]) {
	fs.rmSync(MERGED, { recursive: true, force: true });
	dirs.forEach((dir, index) => {
		fs.cpSync(dir, path.join(MERGED, String(index)), { recursive: true });
	});
}

/**
 * Puts the worlds `setAside` kept back in place; false when none were kept. Right after forge's
 * syncback (`exact`), the kept world replaces what it wrote. A copy left by a syncback that failed
 * or was stopped is put back over the world without deleting anything, since files may have been
 * added since.
 */
export function putBack(exact: boolean, dirs: string[] = worldDirs()): boolean {
	if (!fs.existsSync(MERGED)) return false;
	if (!exact) {
		console.error(
			`A sync that merged a pull stopped before it finished: putting the merged world back from ${MERGED}.`,
		);
	}
	dirs.forEach((dir, index) => {
		const kept = path.join(MERGED, String(index));
		if (!fs.existsSync(kept)) return;
		if (exact) fs.rmSync(dir, { recursive: true, force: true });
		fs.cpSync(kept, dir, { recursive: true });
	});
	fs.rmSync(MERGED, { recursive: true, force: true });
	return true;
}

/** A multi-place game's lock on its shared world, in the repository's .forge folder; undefined in a game of one place. */
function lockFile(dirs: string[] = worldDirs()): string | undefined {
	const shared = dirs[1];
	return shared === undefined
		? undefined
		: path.join(path.resolve(shared, "..", "..", ".."), ".forge", "world-sync.lock");
}

/**
 * Takes the shared world's lock for this place's sync: two places syncing at once would each write
 * their Studio's copy of the shared world over the other's edits.
 */
function lock() {
	const file = lockFile();
	if (file === undefined) return;
	try {
		const held = JSON.parse(fs.readFileSync(file, "utf8")) as { owner: string; at: number };
		if (held.owner !== process.cwd() && Date.now() - held.at < LOCK_MS) {
			fail(
				`Another place (${path.basename(held.owner)}) is syncing the shared world right now: sync again in a moment. A lock older than ${LOCK_MS / 1000} seconds is taken over.`,
			);
		}
	} catch {}
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify({ owner: process.cwd(), at: Date.now() }));
}

function unlock() {
	const file = lockFile();
	if (file === undefined || !fs.existsSync(file)) return;
	try {
		if ((JSON.parse(fs.readFileSync(file, "utf8")) as { owner: string }).owner === process.cwd()) fs.rmSync(file);
	} catch {}
}

function release(message: string): never {
	unlock();
	return fail(message);
}

/** The place's syncback, before forge's own: exits with why it mustn't run, or merges a moved world/. */
export function beforeSyncback() {
	// The save this syncback reads, before anything else runs: a later save is synced next time.
	const place = modified();
	lock();
	// A syncback that failed after a merge left Studio's copy in world/: the merged one comes first.
	putBack(false);
	const building = read();
	if (building.world === undefined && building.pending !== undefined) {
		// forge's save watcher can fire on the place a starting session just built, before the build's
		// own hook recorded it.
		if (place === undefined || place < building.pending.at) {
			release(`${PLACE} is still being built, so there is nothing to sync yet; the next save syncs.`);
		}
		built();
	}
	const stamp = read();
	const problem = staleness(stamp, hashWorlds());
	if (problem !== undefined && problem !== "merge") release(problem);
	if (!fs.existsSync(PLACE)) release(`${PLACE} doesn't exist: save the place in Studio first.`);
	let lines: string[];
	try {
		lines = unmapped();
	} catch (error) {
		return release((error as Error).message);
	}
	const repeated = lines.filter((line) => line.startsWith("duplicate\t"));
	if (repeated.length > 0) release(duplicateMessage(repeated));
	if (lines.length > 0) release(unmappedMessage(lines, worldDirs().length > 1));
	if (problem === undefined) {
		const { merging: _, ...rest } = stamp;
		write({ ...rest, syncing: place });
		return;
	}
	const merged = mergeOrFail(stamp, place);
	if (merged.conflicted) release(`Merged what could be merged; a conflict needs you:\n${merged.report}`);
	// forge's own syncback runs next and writes Studio's older copy over what the pull changed;
	// after-syncback puts this merged world back.
	setAside(worldDirs());
	// A sync that found nothing new (Studio's save watcher merged first) keeps the report of the one that did.
	const now = read();
	write({ ...now, syncing: place, merging: true, report: merged.empty && now.report ? now.report : merged.report });
	console.error(merged.report);
}

/** First after forge's syncback: the merged world replaces what it wrote. */
export function afterSyncback() {
	putBack(true);
}

export function synced() {
	const stamp = read();
	if (stamp.merging === true) {
		// Studio's place still lacks the pulled changes, so the session keeps the base it was built from.
		const { merging: _, syncing, ...rest } = stamp;
		write({ ...rest, place: syncing ?? modified() });
		unlock();
		return;
	}
	// world/ is now what Studio holds, so no conflict's side is needed to merge from.
	fs.rmSync(SETTLED, { recursive: true, force: true });
	write({ world: hashWorlds(), base: snapshotWorld(worldDirs()), place: stamp.syncing ?? modified() });
	unlock();
}

/** Prints what the last sync merged, once. */
export function report() {
	const { report: text, ...stamp } = read();
	if (text === undefined) return;
	console.log(text);
	write(stamp);
}

/** The error message in forge's JSON output, which is one object per line. */
function reasonOf(output: string): string | undefined {
	for (const line of output.split("\n").reverse()) {
		try {
			const message = (JSON.parse(line) as { error?: { message?: string } }).error?.message;
			if (message !== undefined) return message;
		} catch {}
	}
	return undefined;
}

/** Before forge builds the place: sync back what Studio saved since the last build or sync. */
export function beforeOpen() {
	putBack(false);
	const stamp = read();
	const now = modified();
	if (now !== undefined && now !== stamp.place) {
		console.error(`${PLACE} holds edits Studio saved and nothing synced: syncing them into world/ before the rebuild.`);
		const sync = spawnSync("forge", ["syncback"], { encoding: "utf8", shell: process.platform === "win32" });
		if (sync.status !== 0) {
			fail(
				`${reasonOf(sync.stdout ?? "") ?? sync.error?.message ?? sync.stderr?.trim()}\nNot rebuilding ${PLACE}: Studio's saved edits aren't all in world/. Fix the above, or delete ${PLACE} to drop the ones that aren't (what a merge already wrote into world/ stays: see \`git diff world/\`).`,
			);
		}
	}
	write({ ...read(), pending: { at: Date.now(), world: hashWorlds(), base: snapshotWorld(worldDirs()) } });
}

/** After a build: if it rebuilt the place, record what it was built from. */
export function built() {
	const { pending, ...stamp } = read();
	if (pending === undefined) return;
	const now = modified();
	if (now === undefined || now < pending.at) {
		write(stamp);
		return;
	}
	// A new place, from the world as it is: the conflicts' sides were Studio's old place.
	fs.rmSync(SETTLED, { recursive: true, force: true });
	write({ world: pending.world, base: pending.base, place: now, report: stamp.report });
}

if (import.meta.main) {
	const commands: Record<string, () => void> = {
		open: beforeOpen,
		built,
		"before-syncback": beforeSyncback,
		"after-syncback": afterSyncback,
		synced,
		report,
	};
	const command = commands[process.argv[2] ?? ""];
	if (command === undefined)
		fail(`Usage: node .baseplate/tooling/scripts/world-session.ts <${Object.keys(commands).join("|")}>`);
	command();
}
