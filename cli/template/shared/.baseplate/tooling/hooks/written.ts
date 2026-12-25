import fs from "node:fs";
import path from "node:path";
import { type GameModel, gameModel } from "../lib/game.ts";
import { spawnSync } from "../lib/spawn.ts";
import { GENERATED } from "./generated.ts";
import type { HookFiles } from "./own-hooks.ts";
import { cacheFile, GENERATED_FOLDERS, writeCache } from "./project.ts";
import { base, commandsIn, commandWords, gitCommand } from "./shell-words.ts";

const HALF_THE_EDIT_HOOKS_TIMEOUT_MS = 15_000;

/**
 * Where the time before this project's last shell command is kept: inside the game, so its time and
 * the written files' come from the same filesystem's clock (a game under /mnt/c on WSL has another).
 */
const stampFile = (root: string) => cacheFile(root, "baseplate-shell-started");

/** With it, what the hooks' own files held then. */
export const stampShell = (root: string, hooks = "") => writeCache(stampFile(root), hooks);

export function hooksBefore(root: string): HookFiles | undefined {
	try {
		return JSON.parse(fs.readFileSync(stampFile(root), "utf8")) as HookFiles;
	} catch {
		return undefined;
	}
}

export const shellStarted = (root: string) => fs.statSync(stampFile(root), { throwIfNoEntry: false })?.mtimeMs;

/**
 * A file that is there while a session has written files its stop hook hasn't checked. Each session has its own, since
 * several agents can work in one folder: one that only read isn't sent back for what another is halfway through.
 * Writes that name no session, as Cursor's don't, may be any session's.
 */
const writesFile = (root: string, session = "any") =>
	cacheFile(root, path.join("baseplate-wrote", encodeURIComponent(session)));

export function noteWrites(root: string, written: string[], session: string | undefined) {
	const inGame = written.some((file) => !file.startsWith("../") && !path.isAbsolute(file));
	if (inGame) writeCache(writesFile(root, session));
}

export const mayHaveWritten = (root: string, session: string | undefined) =>
	session === undefined || fs.existsSync(writesFile(root, session)) || fs.existsSync(writesFile(root));

export function forgetWrites(root: string, session: string | undefined) {
	for (const file of [writesFile(root, session), writesFile(root)]) fs.rmSync(file, { force: true });
}

export const runsCheck = (command: string) =>
	/(^|[;&|(]|\n)\s*mise\s+(run|r)\s+(-q\s+|--quiet\s+)?(check|ci)\b/.test(command) ||
	/(^|[;&|(]|\n)\s*mise\s+x\s+--\s+node\s+\.baseplate\/tooling\/scripts\/check/.test(command);

// Git commands that bring in files someone else wrote, which aren't the agent's to fix.
const TREE_CHANGES = new Set([
	"checkout",
	"switch",
	"pull",
	"merge",
	"rebase",
	"reset",
	"stash",
	"restore",
	"revert",
	"cherry-pick",
	"am",
]);
export function changesTree(command: string): boolean {
	return commandsIn(command).some(({ words }) => {
		const own = commandWords(words);
		const name = base(own[0] ?? "");
		if (name === "gh") return own[1] === "pr" && /^(checkout|co|merge)$/.test(own[2] ?? "");
		return name === "git" && TREE_CHANGES.has(gitCommand(own).args[0] ?? "");
	});
}

export const movesFiles = (command: string) => /(^|[;&|(]|\n)\s*(git\s+)?(mv|rm)\s/.test(command);
const SOURCES = ["src", "tests", "world", "projects", "scripts", ".agents"];

const ROOT_FILES_ONLY = "";

/** The files written since `since`: at the root, and in the code and test folders the project has besides the usual ones. */
export function writtenSince(
	root: string,
	since: number,
	model: Pick<GameModel, "roots" | "tests"> = gameModel(root),
): string[] {
	const found: string[] = [];
	const walk = (dir: string) => {
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			const relative = dir === ROOT_FILES_ONLY ? entry.name : `${dir}/${entry.name}`;
			if (entry.isDirectory()) {
				if (dir !== ROOT_FILES_ONLY && !GENERATED_FOLDERS.has(entry.name)) walk(relative);
			} else if (
				entry.isFile() &&
				(fs.statSync(path.join(root, relative), { throwIfNoEntry: false })?.mtimeMs ?? 0) >= since
			) {
				found.push(relative);
			}
		}
	};
	walk(ROOT_FILES_ONLY);
	const folders = [...new Set([...SOURCES, ...model.roots, ...model.tests])];
	for (const dir of folders.filter((one) => !folders.some((other) => one.startsWith(`${other}/`)))) walk(dir);
	return found;
}

export function lockTools(root: string, written: string[]): string[] {
	if (!written.includes("mise.toml")) return [];
	const stamp = cacheFile(root, "baseplate-mise-toml");
	let text = "";
	try {
		text = fs.readFileSync(path.join(root, "mise.toml"), "utf8");
		if (fs.readFileSync(stamp, "utf8") === text) return [];
	} catch {}
	const run = spawnSync("mise", ["lock"], {
		cwd: root,
		encoding: "utf8",
		timeout: HALF_THE_EDIT_HOOKS_TIMEOUT_MS,
	});
	if (run.status === 0) {
		writeCache(stamp, text);
		return [];
	}
	const said = `${run.stdout ?? ""}${run.stderr ?? ""}`
		.split("\n")
		.filter((line) => line.trim() !== "" && !/\bWARN\b/.test(line))
		.slice(-5)
		.join("\n");
	return [
		`mise.toml: \`mise lock\` failed, so mise won't install the new pin until it passes:\n${said || (run.error?.message ?? "")}`,
	];
}

const GENERATORS = /\b(mise|rojo|wally|pnpm|npm|npx|sloptor|rbxtsc|forge|lune|stylua|selene|biome|eslint|node|git)\b/;

/** The generated files this command wrote itself: one it doesn't name was written by what it runs, or beside it. */
export function generatedWrites(command: string, written: string[]): string[] {
	if (GENERATORS.test(command)) return [];
	return written.flatMap((file) => {
		if (!command.includes(path.posix.basename(file))) return [];
		const fix = GENERATED.find(([pattern]) => pattern.test(file))?.[1];
		return fix === undefined ? [] : [`${file} is generated, so this edit will be overwritten; ${fix}.`];
	});
}
