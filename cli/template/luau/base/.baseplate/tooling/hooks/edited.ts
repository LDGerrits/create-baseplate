import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { GameModel } from "../lib/game.ts";
import { spawn, spawnSync } from "../lib/spawn.ts";
import { ROBLOX_TYPES } from "../scripts/luau-types.ts";
import { answerInTime, enter, format, formatLuau, LUAU, lintLuau, readEdit, reply, under } from "./edit.ts";
import { luauLspLines } from "./luau-problems.ts";
import { outputOf } from "./output.ts";
import { modelWith, writtenSourceProblems } from "./source-problems.ts";

const RESHAPES = /^(projects\/[^/]+\/)?(world\/|[^/]+\.project\.json$)/;

export function sourcemapFiles(sourcemap: unknown, from: string): string[] {
	const files: string[] = [];
	const visit = (node: { filePaths?: string[]; children?: unknown[] }) => {
		for (const file of node.filePaths ?? []) {
			const at = path.posix.join(from, file.replaceAll("\\", "/"));
			files.push(path.isAbsolute(file) ? file.replaceAll("\\", "/") : at);
		}
		for (const child of node.children ?? []) visit(child as typeof node);
	};
	visit(sourcemap as Parameters<typeof visit>[0]);
	return files;
}

export function sourcemapStale(files: string[], known: Set<string>, root: string, roots: readonly string[]): boolean {
	if (known.size === 0) return false;
	const listed = (file: string) => known.has(file) || known.has(path.posix.join(root.replaceAll("\\", "/"), file));
	return files.some(
		(file) => RESHAPES.test(file) || (under(roots, file) && /\.(luau?|json)$/.test(file) && !listed(file)),
	);
}

/** The files the sourcemaps list: the game's, and each place's. */
function mappedFiles(): Set<string> {
	const places = fs.existsSync("projects") ? fs.readdirSync("projects").map((place) => `projects/${place}`) : [];
	return new Set(
		["", ...places].flatMap((from) => {
			try {
				return sourcemapFiles(JSON.parse(fs.readFileSync(path.join(from, "sourcemap.json"), "utf8")), from);
			} catch {
				return [];
			}
		}),
	);
}

const regenerateLock = (root: string) =>
	path.join(os.tmpdir(), `baseplate-generate-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`);

async function regenerated(root: string) {
	const lock = regenerateLock(root);
	for (const until = Date.now() + 10_000; Date.now() < until; ) {
		if (!fs.existsSync(lock) && !fs.existsSync(`${lock}.again`)) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

function regenerate(root: string) {
	const lock = regenerateLock(root);
	fs.writeFileSync(`${lock}.again`, "");
	for (;;) {
		try {
			fs.mkdirSync(lock);
		} catch {
			if (Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0) < 60_000) return;
			fs.rmSync(lock, { recursive: true, force: true });
			continue;
		}
		try {
			while (fs.existsSync(`${lock}.again`)) {
				fs.rmSync(`${lock}.again`, { force: true });
				spawnSync("mise", ["run", "--quiet", "--skip-deps", "generate"], {
					cwd: root,
					stdio: "ignore",
				});
			}
		} finally {
			fs.rmSync(lock, { recursive: true, force: true });
		}
		if (!fs.existsSync(`${lock}.again`)) return;
	}
}

const regenerateLater = (root: string) =>
	spawn(process.execPath, [import.meta.filename, "--regenerate", root], { detached: true, stdio: "ignore" }).unref();

async function typeProblems(files: string[], root: string, stale: boolean): Promise<string[]> {
	if (stale) await outputOf(process.execPath, [import.meta.filename, "--regenerate", root]);
	await regenerated(root);
	const places = [".baseplate/tooling/scripts/each-place.ts", "--parallel"];
	const analyze = "node {root}/.baseplate/tooling/scripts/analyze.ts";
	return luauLspLines((await outputOf("node", [...places, analyze, "--", ...files])).text);
}

/** `mise run lint`: what is wrong with these files as they are. */
export async function lintProblems(
	files: string[],
	_root: string,
	model: GameModel,
): Promise<{ problems: string[]; notes: string[] }> {
	const [linted, sources] = await Promise.all([lintLuau(files, model), writtenSourceProblems(files)]);
	return {
		problems: [...linted, ...sources],
		notes: model.tools.selene ? [] : ["This project has no selene.toml, so Selene didn't run."],
	};
}

async function checkEdit() {
	const edit = readEdit();
	if (edit === undefined) return;
	const { root, files, problems, notes } = edit;
	if (files.length === 0) {
		if (edit.moved) regenerateLater(root);
		reply(problems, notes);
		return;
	}
	enter(root);
	const found = [...problems];
	answerInTime(() => found, notes);
	const model = modelWith(root, files);
	const luau = files.filter((file) => LUAU.test(file));
	const others = files.filter((file) => !LUAU.test(file));
	const [{ unread, code }, formatted] = await Promise.all([formatLuau(luau, root, model), format(others, root)]);
	found.push(...unread, ...formatted);
	const known = mappedFiles();
	const stale = sourcemapStale(files, known, root, model.roots);
	// A new clone or worktree has neither the sourcemap nor Roblox's types until `generate` writes them.
	const missing = known.size === 0 || !fs.existsSync(ROBLOX_TYPES);
	const typed = edit.wantsTypes && code.length > 0;
	if (stale && !typed) regenerateLater(root);
	const [linted, sources, types] = await Promise.all([
		lintLuau(code, model),
		writtenSourceProblems(code),
		typed ? typeProblems(code, root, stale || missing) : [],
	]);
	reply([...problems, ...types, ...unread, ...formatted, ...linted, ...sources], notes);
}

if (import.meta.main) {
	if (process.argv[2] === "--regenerate") regenerate(process.argv[3] ?? process.cwd());
	else await checkEdit();
}
