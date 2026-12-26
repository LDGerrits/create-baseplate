// What the edit hook (edited.ts) does in both languages: finds the files the agent just wrote, formats
// them, and hands back what is wrong with them. Each language's edited.ts checks its own code.
import fs from "node:fs";
import path from "node:path";
import type { GameModel } from "../lib/game.ts";
import { seleneLibrary } from "../scripts/luau-types.ts";
import { installPackages, useTools } from "./deps.ts";
import { GENERATED, TYPESCRIPT } from "./generated.ts";
import { languageServerOn } from "./language-server.ts";
import { seleneProblems, styluaProblems } from "./luau-problems.ts";
import { outputOf } from "./output.ts";
import { hookChangesNote, hookFiles } from "./own-hooks.ts";
import {
	commandOf,
	isShell,
	namedFiles,
	type Payload,
	patchOf,
	readPayload,
	sessionOf,
	startOf,
	toolOf,
} from "./payload.ts";
import { contextOutput, type Format, formatArg, projectRoot } from "./project.ts";
import {
	filesShown,
	jobNote,
	jobSkills,
	lookedNote,
	newSkills,
	skillNote,
	skillsRead,
	skillsReadIn,
} from "./skill-rules.ts";
import { keepUnchecked, takeUnchecked } from "./unchecked.ts";
import {
	changesTree,
	generatedWrites,
	hooksBefore,
	lockTools,
	movesFiles,
	noteWrites,
	runsCheck,
	shellStarted,
	writtenSince,
} from "./written.ts";

export const LUAU = /\.luau?$/;
const BIOME = /\.(ts|tsx|js|mjs|cjs|json|jsonc)$/;
const MAX_PROBLEMS = 10;

const FORMAT = formatArg(process.argv[2]);
/** Codex speaks Claude Code's format, so its config names it in a second argument. */
const CODEX = process.argv[3] === "codex";

export const under = (folders: readonly string[], file: string) =>
	folders.some((folder) => file.startsWith(`${folder}/`));

export const relativeTo = (root: string, file: string) =>
	path.relative(root, path.resolve(root, file)).split(path.sep).join("/");

export function filesToCheck(files: string[], root: string, start: string): string[] {
	const relative = files.map((file) => relativeTo(root, path.resolve(start, file)));
	return [...new Set(relative)].filter(
		(file) =>
			!file.startsWith("../") &&
			!path.isAbsolute(file) &&
			(LUAU.test(file) || BIOME.test(file)) &&
			!GENERATED.some(([pattern]) => pattern.test(file)),
	);
}

const TO_COME = /^(\S+:\d+) (?:TS2307: Cannot find module '\.|TypeError: Unknown require: game\/(?!.*Packages\/))/;
const UNUSED =
	/^\S+ (?:@typescript-eslint\/no-unused-vars|no-unused-vars|selene\(unused_variable\)|(?:Local|Function|Import)Unused): /;
const UNTYPED = /^\S+ (?:@typescript-eslint\/no-unsafe-|TS70(?:06|31): )/;

/**
 * The problems without those that an agent's next edit often takes away: an import of a file it has still to write,
 * with what follows from it, and a name that nothing uses yet. The check reports what is left of them when it stops.
 */
export function forNow(problems: string[]): string[] {
	const place = (problem: string) => problem.slice(0, problem.indexOf(" "));
	const file = (problem: string) => place(problem).replace(/:\d+$/, "");
	const places = new Set(problems.filter((problem) => TO_COME.test(problem)).map(place));
	const files = new Set([...places].map((at) => at.replace(/:\d+$/, "")));
	const left = problems.filter(
		(problem) =>
			!UNUSED.test(problem) &&
			!(places.has(place(problem)) && (TO_COME.test(problem) || / TypeError: Key '/.test(problem))) &&
			!(files.has(file(problem)) && UNTYPED.test(problem)),
	);
	return left.every(isHint) ? [] : left;
}

const isHint = (problem: string) => problem.startsWith("Hint: ");

/** The first problems of a list, and how many it leaves out. */
export const capped = (problems: string[]) =>
	problems.length <= MAX_PROBLEMS
		? problems
		: [...problems.slice(0, MAX_PROBLEMS), `...and ${problems.length - MAX_PROBLEMS} more`];

export function editedOutput(format: Format, problems: string[], notes: string[] = []): object | undefined {
	if (problems.length === 0 && notes.length === 0) return undefined;
	const shown = [...capped(problems.filter((problem) => !isHint(problem))), ...problems.filter(isHint)];
	const done = TYPESCRIPT ? "its formatting and safe fixes are applied" : "its formatting is fixed already";
	const found = shown.length === 0 ? [] : [`Problems left in what you wrote (${done}):\n${shown.join("\n")}`];
	return contextOutput(format, format === "gemini" ? "AfterTool" : "PostToolUse", [...notes, ...found].join("\n\n"));
}

/** The files of earlier edits this hook checks too, and what to do once it did. */
let late: string[] = [];
let checked = () => {};

const say = (problems: string[], notes: string[]) => {
	const output = editedOutput(FORMAT, forNow(problems), notes);
	if (output !== undefined) console.log(JSON.stringify(output));
};

/** Replies with all there is to say of the files `readEdit` gave. */
export function reply(problems: string[], notes: string[]) {
	checked();
	const more = late.length === 0 ? [] : [`This also checked what an earlier hook had no time for: ${late.join(", ")}.`];
	say(problems, [...notes, ...more]);
}

/**
 * Replies with what is found so far before the agent's tool ends this hook, after 30 seconds: that says nothing, which
 * reads as "no problems", and also ends the ESLint server the hook started, so the next edit would wait as long again.
 */
export function answerInTime(found: () => string[], notes: string[]) {
	const limit = Number(process.env.BASEPLATE_EDIT_HOOK_MS) || 25_000;
	const unfinished =
		"What you just wrote isn't fully checked yet: that took longer than this hook has. The hook of your next edit checks it too, and `mise run check` checks everything.";
	setTimeout(() => {
		say(found(), [...notes, unfinished]);
		process.exit(0);
	}, limit - performance.now()).unref();
}

/**
 * The skills to name for the job a call belongs to, for these written files and for those a shell command shows. Claude Code, Cursor and Copilot
 * load the path rules in .claude/rules (and their copies) themselves, but only when their own tools touch a file: a
 * shell command (`cat file`, `cat > file <<EOF`) loads none, and Codex and Gemini CLI have no such rules.
 */
function skillNotes(root: string, files: string[], payload: Payload): string[] {
	const shell = isShell(payload);
	const command = shell ? (commandOf(payload) ?? "") : "";
	const read = skillsRead(command);
	const session = sessionOf(payload);
	const start = startOf(payload);
	const jobs = jobSkills(root, { tool: toolOf(payload), command, start }, session, read);
	const byFile = shell || CODEX || FORMAT === "gemini";
	const wrote = byFile ? newSkills(root, files, session, read) : [];
	const looked = byFile ? newSkills(root, filesShown(command, root, start), session, read, true) : [];
	if (jobs.length + wrote.length + looked.length === 0) return [];
	const readBefore = new Set(skillsReadIn(payload.transcript_path));
	const unread = (skill: string) => !readBefore.has(skill);
	return [
		...jobs.filter(unread).map(jobNote),
		...wrote.filter(unread).map(skillNote),
		...looked.filter(unread).map(lookedNote),
	];
}

export interface Edit {
	root: string;
	/** The files to format and check: those it wrote, and those an earlier hook had no time for. */
	files: string[];
	/** A shell command moved or removed files. */
	moved: boolean;
	/**
	 * Nothing else type-checks it: Claude Code's language server sees what its edit tools write, and nothing
	 * sees what a shell command, Codex's apply_patch or the other tools' edits do.
	 */
	wantsTypes: boolean;
	problems: string[];
	notes: string[];
}

/** What the call this hook runs after wrote, or undefined when there is nothing to do about it. */
export function readEdit(): Edit | undefined {
	const payload = readPayload();
	const start = startOf(payload);
	const root = projectRoot(start);
	if (root === undefined) return undefined;
	const session = sessionOf(payload);
	const shell = isShell(payload);
	const command = shell ? (commandOf(payload) ?? "") : "";
	const since = shell ? shellStarted(root) : 0;
	if (since === undefined) return undefined;
	const wrote = shell
		? writtenSince(root, since)
		: namedFiles(payload).map((file) => relativeTo(root, path.resolve(start, file)));
	// What a checkout, pull or merge brings in is someone else's work.
	if (changesTree(command)) return undefined;
	noteWrites(root, wrote, session);
	const own = filesToCheck(wrote, root, root).filter((file) => fs.existsSync(path.join(root, file)));
	const hooks = shell ? hooksBefore(root) : undefined;
	const notes = [
		...(hooks === undefined ? [] : hookChangesNote(hooks, hookFiles(root), command)),
		...skillNotes(root, wrote, payload),
	];
	if (runsCheck(command)) {
		const [those, them] = own.length === 1 ? ["file", "it"] : [`${own.length} files`, "them"];
		if (own.length > 0) {
			notes.push(
				`This command ran the check, which covers the ${those} it wrote, so the edit hook left ${them} to it.`,
			);
		}
		reply([], notes);
		return undefined;
	}
	let files = own;
	let wantsTypes = shell || FORMAT !== "claude" || patchOf(payload) !== undefined || CODEX || !languageServerOn(root);
	if (own.length > 0) {
		const left = takeUnchecked(root, session);
		late = left.files.filter((file) => !own.includes(file));
		files = [...own, ...late];
		wantsTypes ||= left.types;
		checked = keepUnchecked(root, session, { files, types: wantsTypes });
	}
	return {
		root,
		files,
		moved: movesFiles(command),
		wantsTypes,
		problems: [...(shell ? generatedWrites(command, wrote) : []), ...lockTools(root, wrote)],
		notes,
	};
}

/** Goes to the project, with its packages installed and its tools on the PATH. */
export function enter(root: string) {
	process.chdir(root);
	installPackages(root, 20_000);
	useTools(root);
}

export function biomeProblems(output: string, root: string): string[] {
	return [...output.matchAll(/^::error title=([^,\n]*),file=([^,\n]+),line=(\d+)[^\n]*?::(.*)$/gm)].map(
		([, title, file = "", line, message]) => `${relativeTo(root, file)}:${line} biome(${title}): ${message}`,
	);
}

/** Formats these files with Biome, with its safe fixes, and returns what is left. */
export async function format(files: string[], root: string): Promise<string[]> {
	if (files.length === 0) return [];
	const flags = ["--write", "--reporter=github", "--no-errors-on-unmatched", "--files-ignore-unknown=true"];
	return biomeProblems((await outputOf("biome", ["check", ...flags, ...files], ["stdout"])).text, root);
}

/** Formats these Luau files: what StyLua can't read in them, and those of the game's code that it can. */
export async function formatLuau(
	files: string[],
	root: string,
	model: GameModel,
): Promise<{ unread: string[]; code: string[] }> {
	const formats = files.length > 0 && model.tools.stylua;
	const unread = formats ? styluaProblems((await outputOf("stylua", files, ["stderr"])).text, root) : [];
	const code = files.filter(
		(file) => under([...model.roots, ...model.tests], file) && !unread.some((p) => p.startsWith(`${file}:`)),
	);
	return { unread, code };
}

export async function lintLuau(files: string[], model: GameModel): Promise<string[]> {
	if (files.length === 0 || !model.tools.selene) return [];
	// Without the network, every edit would wait for the tries.
	await seleneLibrary([]);
	const problems: string[] = [];
	// A command line has a limit, which Windows reaches at a few hundred files.
	for (let from = 0; from < files.length; from += 200) {
		const args = ["--display-style=json2", "--no-summary", ...files.slice(from, from + 200)];
		const { status, text } = await outputOf("selene", args);
		const found = seleneProblems(text);
		if (found.length === 0 && typeof status === "number" && status !== 0) return [`selene failed: ${text.trim()}`];
		problems.push(...found);
	}
	return problems;
}
