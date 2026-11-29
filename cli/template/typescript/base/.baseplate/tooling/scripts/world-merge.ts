// Merges what Studio changed in a place into a world/ that has moved on since the place was built
// (a pull or a branch switch while Studio was open). .baseplate/tooling/scripts/world-session.ts runs it when a
// syncback finds world/ changed; plain syncback would write Studio's older copy over those changes.
//
// The place's base is a git tree of world/ recorded when it was built. Syncback against that base
// gives Studio's version; each file Studio changed is then merged into the current world/: a file
// only Studio changed is taken, a file both changed is merged three ways (rbx-merge for .rbxm and
// .rbxmx, a key by key merge for the project files, git merge-file for other text), and a file
// only the pull changed stays.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tidyWorld } from "./world-tidy.ts";

export type Run = (
	command: string,
	args: string[],
	options?: { cwd?: string; env?: NodeJS.ProcessEnv },
) => { status: number | null; stdout: string; stderr: string };

/** The environment without a git hook's variables (GIT_DIR, GIT_INDEX_FILE), which would point git at another repository. */
export const gitEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
	...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))),
	...extra,
});

/** Tools that are executables everywhere, run without a shell; the rest (rogen, forge) are npm's .cmd shims on Windows. */
const EXECUTABLES = new Set(["git", "rbx-merge", "rojo", "lune"]);

export const realRun: Run = (command, args, options) => {
	// Windows runs a .cmd shim only through a shell, which splits unquoted arguments at spaces (a
	// path under a user name like "John Smith"), so each argument is quoted there.
	const shell = process.platform === "win32" && !EXECUTABLES.has(command);
	const quoted = args.map((arg) => `"${arg.replaceAll('"', '""')}"`);
	const result = spawnSync(shell ? [command, ...quoted].join(" ") : command, shell ? [] : args, {
		encoding: "utf8",
		shell,
		maxBuffer: 256 * 1024 * 1024,
		...options,
		env: options?.env ?? (command === "git" ? gitEnv() : process.env),
	});
	return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr || result.error?.message || "" };
};

const posix = (file: string) => file.replaceAll("\\", "/");

/** Where `dir` is in its git repository: the repository's root and `dir`'s path from it. */
function locate(dir: string, run: Run): { top: string; rel: string } | undefined {
	const top = run("git", ["rev-parse", "--show-toplevel"], { cwd: dir });
	if (top.status !== 0 || top.stdout.trim() === "") return undefined;
	// Both sides as their real, long paths: Windows can give the temp folder in its 8.3 short form
	// (C:\Users\RUNNER~1), which git prints in full, and the two would never share a prefix.
	const real = (file: string) => {
		try {
			return fs.realpathSync.native(path.resolve(file));
		} catch {
			return path.resolve(file);
		}
	};
	const root = real(top.stdout.trim());
	return { top: root, rel: posix(path.relative(root, real(dir))) };
}

// Snapshots keep each file's bytes: Git for Windows' default core.autocrlf would write the base
// back with CRLF line endings, unlike the world's files beside it.
const BYTES = ["-c", "core.autocrlf=false"];

function withIndex<T>(use: (env: NodeJS.ProcessEnv) => T): T {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "world-index-"));
	try {
		return use(gitEnv({ GIT_INDEX_FILE: path.join(folder, "index") }));
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

/**
 * A git tree id for everything in `dirs` (one folder, or several of one repository) that git
 * doesn't ignore, untracked files included, made with a temporary index so the repository's own
 * index and history stay as they were. Undefined outside a repository.
 */
export function snapshotWorld(dirs: string | string[], run: Run = realRun): string | undefined {
	const places = [dirs].flat().map((dir) => locate(dir, run));
	const [first] = places;
	if (first === undefined || places.some((place) => place === undefined || place.top !== first.top)) return undefined;
	return withIndex((env) => {
		const options = { cwd: first.top, env };
		const paths = places.map((place) => (place?.rel === "" ? "." : (place?.rel as string)));
		if (run("git", [...BYTES, "add", "-A", "--", ...paths], options).status !== 0) return undefined;
		const tree = run("git", ["write-tree"], options);
		return tree.status === 0 ? tree.stdout.trim() : undefined;
	});
}

/** Writes the files of a snapshot's tree to `into`, below the path `dir` has from the repository's root. */
export function restoreWorld(tree: string, dir: string, into: string, run: Run = realRun): string {
	const place = locate(dir, run);
	if (place === undefined) throw new Error("not in a git repository");
	withIndex((env) => {
		const options = { cwd: place.top, env };
		const read = run("git", [...BYTES, "read-tree", tree], options);
		if (read.status !== 0) throw new Error(`git can't read the tree ${tree}: ${read.stderr.trim()}`);
		fs.mkdirSync(into, { recursive: true });
		const out = run("git", [...BYTES, "checkout-index", "-a", `--prefix=${posix(into)}/`], options);
		if (out.status !== 0) throw new Error(`git can't write the tree ${tree}: ${out.stderr.trim()}`);
	});
	return path.join(into, place.rel);
}

export interface Conflict {
	/** The file's path in world/. */
	file: string;
	/** What to do about it. */
	steps: string;
	/** The folder rbx-merge or the merge keeps the sides in; the conflict is open while it exists. */
	stash: string;
}

export interface Outcome {
	/** Files Studio changed that the pull left alone: Studio's version was taken. */
	taken: string[];
	/** Files both changed, merged without a conflict. */
	merged: string[];
	/** Files Studio deleted that the pull left alone. */
	removed: string[];
	/** Changes of Studio's the pull's own changes outweigh, and why. */
	kept: string[];
	conflicts: Conflict[];
}

export const emptyOutcome = (): Outcome => ({ taken: [], merged: [], removed: [], kept: [], conflicts: [] });

function listFiles(dir: string): Map<string, Buffer> {
	const files = new Map<string, Buffer>();
	const walk = (folder: string) => {
		if (!fs.existsSync(folder)) return;
		for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
			const file = path.join(folder, entry.name);
			if (entry.isDirectory()) walk(file);
			else files.set(posix(path.relative(dir, file)), fs.readFileSync(file));
		}
	};
	walk(dir);
	return files;
}

type Json = unknown;
const isObject = (value: Json): value is Record<string, Json> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON value as a string that doesn't depend on key order or layout. */
function canonical(value: Json): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
	if (isObject(value)) {
		return `{${Object.keys(value)
			.sort()
			.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
			.join(",")}}`;
	}
	return JSON.stringify(value) ?? "undefined";
}

const same = (a: Json, b: Json) => canonical(a) === canonical(b);

/** Merges three versions of a JSON value key by key; `conflicts` gets the path of each key both changed differently. */
export function mergeJson(base: Json, ours: Json, theirs: Json, at: string[], conflicts: string[]): Json {
	if (same(ours, theirs)) return ours;
	if (same(base, ours)) return theirs;
	if (same(base, theirs)) return ours;
	if (isObject(ours) && isObject(theirs) && (isObject(base) || base === undefined)) {
		const merged: Record<string, Json> = {};
		for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
			const value = mergeJson(base?.[key], ours[key], theirs[key], [...at, key], conflicts);
			if (value !== undefined) merged[key] = value;
		}
		return merged;
	}
	conflicts.push(at.join("."));
	return ours;
}

const isRoblox = (file: string) => /\.rbxmx?$/i.test(file);
const isJson = (file: string) => file.endsWith(".json");

function parseJson(buffer: Buffer | undefined): Json {
	return buffer === undefined ? undefined : JSON.parse(buffer.toString("utf8"));
}

export interface MergeInput {
	/** The world's files as the place was built from them, as Studio's syncback left them, and now. */
	base: string;
	studio: string;
	current: string;
	/** The folder to write to: the world itself. */
	world: string;
	/** The world's path from the repository's root, and the root. */
	rel: string;
	top: string;
	/**
	 * A folder that keeps Studio's version of each file at its last conflict. Once the conflict is
	 * resolved, a later merge of that file starts from it, so only what Studio changed since is
	 * merged, and the resolution stands.
	 */
	settled?: string;
	run?: Run;
}

/**
 * Whether a conflict still waits for a person: rbx-merge's report has a conflict left to choose,
 * or, for a file merged by hand, its stash folder is still there.
 */
export function isOpen(conflict: Conflict): boolean {
	if (!fs.existsSync(conflict.stash)) return false;
	const report = path.join(conflict.stash, "conflicts.txt");
	return !fs.existsSync(report) || fs.readFileSync(report, "utf8").includes("= unresolved");
}

/** The command that resolves a stashed conflict, as one to run from the repository's root. */
export function resolveSteps(stash: string, file: string): string {
	return `rbx-merge resolve --stash-dir ${stash} --out ${file}`;
}

/**
 * Applies what Studio changed (base to studio) to the world, three-way per file. Writes into
 * `world` and returns what it did.
 */
export function mergeWorlds(input: MergeInput): Outcome {
	const run = input.run ?? realRun;
	const base = listFiles(input.base);
	const studio = listFiles(input.studio);
	const current = listFiles(input.current);
	const outcome = emptyOutcome();
	const atConflict = (file: string): Buffer | undefined => {
		if (input.settled === undefined) return undefined;
		const kept = path.join(input.settled, ...file.split("/"));
		return fs.existsSync(kept) ? fs.readFileSync(kept) : undefined;
	};
	const names = [...new Set([...base.keys(), ...studio.keys(), ...current.keys()])].sort();
	const equal = (a: Buffer | undefined, b: Buffer | undefined, file: string) => {
		if (a === undefined || b === undefined) return a === b;
		if (a.equals(b)) return true;
		if (!isJson(file)) return false;
		try {
			return same(parseJson(a), parseJson(b));
		} catch {
			return false;
		}
	};
	const target = (file: string) => path.join(input.world, ...file.split("/"));
	const write = (file: string, content: Buffer) => {
		fs.mkdirSync(path.dirname(target(file)), { recursive: true });
		fs.writeFileSync(target(file), content);
	};
	const remove = (file: string) => {
		fs.rmSync(target(file), { force: true });
		for (let folder = path.dirname(target(file)); folder !== input.world; folder = path.dirname(folder)) {
			if (fs.readdirSync(folder).length > 0) break;
			fs.rmdirSync(folder);
		}
	};

	for (const file of names) {
		const s = studio.get(file);
		const b = atConflict(file) ?? base.get(file);
		const c = current.get(file);
		if (equal(b, s, file) || equal(c, s, file)) continue;
		if (equal(b, c, file)) {
			if (s === undefined) {
				remove(file);
				outcome.removed.push(file);
			} else {
				write(file, s);
				outcome.taken.push(file);
			}
			continue;
		}
		if (s === undefined) {
			outcome.kept.push(`${file}: Studio deleted it, but the pull changed it, so it stays`);
			continue;
		}
		const repoFile = `${input.rel === "" ? "" : `${input.rel}/`}${file}`;
		const stash = `.rbxmerge/${repoFile}`;
		const stashDir = path.join(input.top, ".rbxmerge", ...repoFile.split("/"));
		const conflict = (steps: string) => {
			outcome.conflicts.push({ file, steps, stash: stashDir });
			if (input.settled !== undefined) {
				const kept = path.join(input.settled, ...file.split("/"));
				fs.mkdirSync(path.dirname(kept), { recursive: true });
				fs.writeFileSync(kept, s);
			}
		};
		const keepSides = (extra: Record<string, Buffer | undefined>) => {
			fs.rmSync(stashDir, { recursive: true, force: true });
			fs.mkdirSync(stashDir, { recursive: true });
			for (const [name, content] of Object.entries({ base: b, ours: c, theirs: s, ...extra })) {
				if (content !== undefined) fs.writeFileSync(path.join(stashDir, name), content);
			}
		};
		if (c === undefined) {
			keepSides({});
			conflict(
				`the pull deleted it and Studio changed it: to keep Studio's version, copy ${stash}/theirs to ${repoFile}; then delete ${stash}`,
			);
			continue;
		}

		if (isRoblox(file) && b !== undefined) {
			const work = fs.mkdtempSync(path.join(os.tmpdir(), "world-merge-"));
			try {
				const [baseFile, oursFile, theirsFile, outFile] = ["base", "ours", "theirs", "out"].map((name) =>
					path.join(work, `${name}${path.extname(file)}`),
				);
				fs.writeFileSync(baseFile as string, b);
				fs.writeFileSync(oursFile as string, c);
				fs.writeFileSync(theirsFile as string, s);
				fs.rmSync(stashDir, { recursive: true, force: true });
				const result = run("rbx-merge", [
					"merge",
					"--base",
					baseFile as string,
					"--ours",
					oursFile as string,
					"--theirs",
					theirsFile as string,
					"--out",
					outFile as string,
					"--path",
					repoFile,
					"--stash-dir",
					stashDir,
				]);
				if (result.status === 0 && fs.existsSync(outFile as string)) {
					// rbx-merge's output isn't byte for byte the input's, so a merge that changed nothing is told by its text.
					const text = (name: string) => run("rbx-merge", ["textconv", name]).stdout;
					if (text(outFile as string) !== text(oursFile as string)) {
						write(file, fs.readFileSync(outFile as string));
						outcome.merged.push(file);
					}
				} else if (fs.existsSync(path.join(stashDir, "conflicts.txt"))) {
					conflict(
						`pick a side in ${stash}/conflicts.txt, then from the repository's root: ${resolveSteps(stash, repoFile)}`,
					);
				} else {
					throw new Error(`rbx-merge failed on ${file}: ${(result.stderr || result.stdout).trim()}`);
				}
			} finally {
				fs.rmSync(work, { recursive: true, force: true });
			}
		} else if (isJson(file) && b !== undefined) {
			const clashes: string[] = [];
			const merged = mergeJson(parseJson(b), parseJson(c), parseJson(s), [], clashes);
			if (clashes.length === 0) {
				if (!same(merged, parseJson(c))) {
					write(file, Buffer.from(`${JSON.stringify(merged, null, "\t")}\n`));
					outcome.merged.push(file);
				}
			} else {
				keepSides({});
				conflict(
					`both changed ${clashes.map((key) => key || "the file").join(", ")}: choose in ${file} (Studio's version is ${stash}/theirs), then delete ${stash}`,
				);
			}
		} else if (!isRoblox(file) && b !== undefined && ![b, c, s].some((buffer) => buffer.includes(0))) {
			const work = fs.mkdtempSync(path.join(os.tmpdir(), "world-merge-"));
			try {
				const [baseFile, oursFile, theirsFile] = ["base", "ours", "theirs"].map((name) => path.join(work, name));
				fs.writeFileSync(baseFile as string, b);
				fs.writeFileSync(oursFile as string, c);
				fs.writeFileSync(theirsFile as string, s);
				const result = run("git", ["merge-file", "-p", oursFile as string, baseFile as string, theirsFile as string]);
				if (result.status === 0) {
					if (result.stdout !== c.toString("utf8")) {
						write(file, Buffer.from(result.stdout));
						outcome.merged.push(file);
					}
				} else {
					keepSides({ "merged.txt": Buffer.from(result.stdout) });
					conflict(
						`both changed it: edit ${file} by hand (Studio's version is ${stash}/theirs, the conflict ${stash}/merged.txt), then delete ${stash}`,
					);
				}
			} finally {
				fs.rmSync(work, { recursive: true, force: true });
			}
		} else {
			keepSides({});
			conflict(
				`both changed it and it can't be merged: keep ${file} or copy Studio's version from ${stash}/theirs over it, then delete ${stash}`,
			);
		}
	}
	return outcome;
}

/** The outcome as text for a person: what merged, what stayed and each conflict with its steps. */
export function describe(outcome: Outcome): string {
	const lines: string[] = [];
	const list = (title: string, files: string[]) => {
		if (files.length > 0) lines.push(`${title}: ${files.join(", ")}`);
	};
	list("Took Studio's version of", outcome.taken);
	list("Merged Studio's changes into", outcome.merged);
	list("Deleted, as Studio did", outcome.removed);
	for (const note of outcome.kept) lines.push(note);
	for (const { file, steps } of outcome.conflicts) lines.push(`Conflict in ${file}: ${steps}`);
	if (lines.length === 0) lines.push("Studio's place held no changes that world/ lacked.");
	return lines.map((line) => `  ${line}`).join("\n");
}

export interface SyncInput {
	/** The world folders (a multi-place game's shared world is one) and the git tree they were built from. */
	worlds: string[];
	base: string;
	/** The project file that syncback reads, relative to `from`. */
	project: string;
	/** The place's folder, which `project`'s paths are relative to; the first world by default. */
	from?: string;
	/** The place to read. */
	place: string;
	/** The command that runs Rojo's syncback. */
	rojo: string;
	/** A folder that keeps Studio's side of each conflict (see MergeInput), a subfolder per world. */
	settled?: string;
	run?: Run;
}

/**
 * Syncs the place into the worlds when they changed since the place was built: syncback against
 * the base the place was built from, then Studio's changes onto the worlds as they are now. The
 * base is restored whole, each folder at its path in the repository, so the project that maps
 * several of them reaches each as it does in the game.
 */
export function syncStale(input: SyncInput): Outcome {
	const run = input.run ?? realRun;
	const [first] = input.worlds;
	if (first === undefined) throw new Error("no world folder to sync");
	const from = path.resolve(input.from ?? first);
	const place = locate(from, run);
	const where = input.worlds.map((world) => locate(world, run));
	if (place === undefined || where.some((found) => found === undefined)) throw new Error("not in a git repository");
	const work = fs.mkdtempSync(path.join(os.tmpdir(), "world-merge-"));
	try {
		const baseRoot = path.join(work, "base");
		restoreWorld(input.base, first, baseRoot, run);
		const nowTree = snapshotWorld(input.worlds, run);
		if (nowTree === undefined) throw new Error("git couldn't record the worlds' current files");
		const currentRoot = path.join(work, "current");
		restoreWorld(nowTree, first, currentRoot, run);
		const studioRoot = path.join(work, "studio");
		fs.cpSync(baseRoot, studioRoot, { recursive: true });
		const project = path.join(studioRoot, ...place.rel.split("/").filter(Boolean), input.project);
		// A generated project (world.project.json) isn't part of the worlds' files.
		if (!fs.existsSync(project)) {
			fs.mkdirSync(path.dirname(project), { recursive: true });
			fs.copyFileSync(path.resolve(from, input.project), project);
		}
		const syncback = run(input.rojo, ["syncback", project, "--input", path.resolve(input.place), "--non-interactive"]);
		if (syncback.status !== 0) {
			throw new Error(
				`Rojo couldn't sync ${input.place} against the base world: ${(syncback.stderr || syncback.stdout).trim()}`,
			);
		}
		for (const found of where) tidyWorld(path.join(studioRoot, ...(found?.rel ?? "").split("/").filter(Boolean)));
		const outcome = emptyOutcome();
		input.worlds.forEach((world, index) => {
			const found = where[index] as { top: string; rel: string };
			const label = index === 0 ? "" : `${posix(path.relative(from, world))}/`;
			const under = (root: string) => path.join(root, ...found.rel.split("/").filter(Boolean));
			const part = mergeWorlds({
				base: under(baseRoot),
				studio: under(studioRoot),
				current: under(currentRoot),
				world: path.resolve(world),
				rel: found.rel,
				top: found.top,
				settled: input.settled === undefined ? undefined : path.join(input.settled, String(index)),
				run,
			});
			outcome.taken.push(...part.taken.map((file) => label + file));
			outcome.merged.push(...part.merged.map((file) => label + file));
			outcome.removed.push(...part.removed.map((file) => label + file));
			outcome.kept.push(...part.kept.map((note) => label + note));
			outcome.conflicts.push(...part.conflicts.map((conflict) => ({ ...conflict, file: label + conflict.file })));
		});
		return outcome;
	} finally {
		fs.rmSync(work, { recursive: true, force: true });
	}
}
