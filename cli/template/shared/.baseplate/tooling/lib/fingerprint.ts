import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { languageOf, placesOf, tsOption } from "./game.ts";

const git = (cwd: string, args: string[], env: Record<string, string> = {}) =>
	spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024 });

const out = (cwd: string, args: string[], env?: Record<string, string>): string | undefined => {
	const run = git(cwd, args, env);
	return run.status === 0 ? run.stdout.trim() : undefined;
};

export function stateId(cwd: string, source: "files" | "index"): string | undefined {
	if (source === "index") return out(cwd, ["write-tree"]);
	const real = process.env.GIT_INDEX_FILE ?? out(cwd, ["rev-parse", "--git-path", "index"]);
	if (real === undefined) return undefined;
	const copy = `${path.resolve(cwd, real)}.state-${process.pid}`;
	try {
		try {
			fs.copyFileSync(path.resolve(cwd, real), copy);
			// Git re-reads a file whose time isn't older than its index's, to catch a change made in the same
			// instant as the last `git add`. The copy keeps the index's time (less a millisecond), or it
			// would look newer and a same-size edit made just after that add would go unseen.
			const at = fs.statSync(path.resolve(cwd, real)).mtimeMs / 1000 - 0.001;
			fs.utimesSync(copy, at, at);
		} catch {}
		const env = { GIT_INDEX_FILE: copy };
		if (git(cwd, ["add", "-A", "--", "."], env).status !== 0) return undefined;
		return out(cwd, ["write-tree"], env);
	} finally {
		fs.rmSync(copy, { force: true });
	}
}

export function partId(cwd: string, tree: string, belongs: (file: string) => boolean): string | undefined {
	const listed = out(cwd, ["ls-tree", "-r", "--full-tree", "-z", tree]);
	if (listed === undefined) return undefined;
	// With --full-tree, paths are from the repo's top; the project may sit in a folder of it.
	const prefix = out(cwd, ["rev-parse", "--show-prefix"]) ?? "";
	const hash = createHash("sha256");
	for (const entry of listed.split("\0")) {
		const tab = entry.indexOf("\t");
		const file = entry.slice(tab + 1);
		if (tab === -1 || !file.startsWith(prefix) || !belongs(file.slice(prefix.length))) continue;
		hash.update(`${entry}\0`);
	}
	return hash.digest("hex");
}

export function recordFile(cwd: string, name: string): string | undefined {
	const folder = (out(cwd, ["rev-parse", "--show-prefix"]) ?? "").replace(/\/$/, "").replaceAll("/", "-");
	const at = out(cwd, ["rev-parse", "--git-path", folder === "" ? name : `${folder}-${name}`]);
	return at === undefined || at === "" ? undefined : path.resolve(cwd, at);
}

export function readRecord(cwd: string, name: string): string | undefined {
	const file = recordFile(cwd, name);
	try {
		return file === undefined ? undefined : fs.readFileSync(file, "utf8").trim();
	} catch {
		return undefined;
	}
}

export function writeRecord(cwd: string, name: string, id: string): void {
	const file = recordFile(cwd, name);
	try {
		if (file !== undefined) fs.writeFileSync(file, `${id}\n`);
	} catch {}
}

export const CHECK_RECORD = "check-passed";
const OUTPUTS_RECORD = "check-outputs-passed";

/**
 * The names of the files the compiler wrote, which a pass depends on too: one that is gone fails the built game,
 * and nothing in the sources says so.
 */
export function outputsId(root: string): string {
	const hash = createHash("sha256");
	for (const { name, dir } of languageOf(root) === "typescript" ? placesOf(root) : []) {
		const tsconfig = dir === "." ? "tsconfig.json" : `tsconfig.${name}.json`;
		try {
			const outDir = path.join(root, tsOption(root, tsconfig, "outDir", "out"));
			for (const file of fs.readdirSync(outDir, { recursive: true, encoding: "utf8" }).sort()) {
				if (file.endsWith(".luau")) hash.update(`${dir}/${file}\0`);
			}
		} catch {}
	}
	return hash.digest("hex");
}

/** Records that the check passed on this tree, with what is compiled now. */
export function recordPass(cwd: string, tree: string): void {
	writeRecord(cwd, CHECK_RECORD, tree);
	writeRecord(cwd, OUTPUTS_RECORD, outputsId(cwd));
}

export const outputsPassed = (cwd: string) => outputsId(cwd) === readRecord(cwd, OUTPUTS_RECORD);

export function alreadyPassed(cwd: string, source: "files" | "index"): boolean {
	const id = stateId(cwd, source);
	return id !== undefined && id === readRecord(cwd, CHECK_RECORD) && outputsPassed(cwd);
}

export const isMarkdown = (file: string) => /\.md$/i.test(file);

export function markdownOnly(files: string[]): boolean {
	return files.length > 0 && files.every(isMarkdown);
}

export function stagedFiles(cwd: string): string[] {
	const run = git(cwd, ["diff", "--cached", "--no-renames", "--name-only", "-z", "--relative"]);
	return run.status === 0 ? run.stdout.split("\0").filter((file) => file !== "") : [];
}

export function commitSkip(cwd: string, staged: string[]): string | undefined {
	if (markdownOnly(staged)) return "only Markdown is staged, which the check doesn't read";
	if (alreadyPassed(cwd, "index")) return "the check already passed on exactly the staged files";
	return undefined;
}
