import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { type GameModel, gameModel, mappedIn } from "../lib/game.ts";
import { seleneLibrary } from "../scripts/luau-types.ts";
import { installPackages, useTools } from "./deps.ts";
import { fixable, type Linted, lintViaServer } from "./eslint-server.ts";
import { GENERATED, namedFiles, type Payload, patched, toolInput } from "./guard.ts";
import { hintsFor } from "./hints.ts";
import { languageServerOn } from "./language-server.ts";
import { luauLspLines, seleneProblems, styluaProblems } from "./luau-problems.ts";
import { type Format, formatArg, projectRoot } from "./project.ts";
import { newSkills, sessionOf, skillNote, skillsRead, skillsReadIn } from "./skill-rules.ts";
import { writtenSourceProblems } from "./source-problems.ts";
import {
	changesTree,
	generatedWrites,
	isShell,
	lockTools,
	movesFiles,
	noteWrites,
	runsCheck,
	shellStarted,
	writtenSince,
} from "./written.ts";

const FORMATS = /\.(ts|tsx|js|mjs|cjs|json|jsonc)$/;
const LUAU = /\.luau?$/;
const under = (folders: readonly string[], file: string) => folders.some((folder) => file.startsWith(`${folder}/`));
const lints = (file: string, roots: readonly string[]) => under(roots, file) && /\.tsx?$/.test(file);

const MAX_PROBLEMS = 10;

export function editedFiles(payload: Payload): string[] {
	const input = toolInput(payload);
	// Codex reports its edits as one apply_patch call, the patch in `command`.
	if ((payload.tool_name ?? payload.toolName) === "apply_patch") {
		return typeof input.command === "string" ? patched(input.command) : [];
	}
	return namedFiles(payload, input);
}

export function filesToCheck(files: string[], root: string, start: string): string[] {
	const relative = files.map((file) => path.relative(root, path.resolve(start, file)).split(path.sep).join("/"));
	return [...new Set(relative)].filter(
		(file) =>
			!file.startsWith("../") &&
			!path.isAbsolute(file) &&
			(FORMATS.test(file) || LUAU.test(file)) &&
			!GENERATED.some(([pattern]) => pattern.test(file)),
	);
}

export function editedOutput(format: Format, problems: string[], notes: string[] = []): object | undefined {
	if (problems.length === 0 && notes.length === 0) return undefined;
	const hints = problems.filter((problem) => problem.startsWith("Hint: "));
	const listed = problems.filter((problem) => !problem.startsWith("Hint: "));
	const shown = listed.slice(0, MAX_PROBLEMS);
	if (listed.length > MAX_PROBLEMS) shown.push(`...and ${listed.length - MAX_PROBLEMS} more`);
	shown.push(...hints);
	const found =
		problems.length === 0
			? []
			: [`Problems left in what you just wrote (its formatting and safe fixes are applied):\n${shown.join("\n")}`];
	const message = [...notes, ...found].join("\n\n");
	switch (format) {
		case "copilot":
			return { additionalContext: message };
		case "cursor":
			return { additional_context: message };
		case "gemini":
			return { hookSpecificOutput: { hookEventName: "AfterTool", additionalContext: message } };
		default:
			return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } };
	}
}

const relative = (file: string) => path.relative(process.cwd(), file).split(path.sep).join("/");

function eslintProblems(result: Linted): string[] {
	return result.messages
		.filter((m) => !fixable(m.ruleId, true) || fixable(m.ruleId, false))
		.map((m) => `${relative(result.filePath)}:${m.line} ${m.ruleId ?? "error"}: ${m.message}`);
}

/**
 * The problems without those another one causes: past a syntax error the compiler and ESLint misread the rest of
 * the file, and where a type is missing ESLint finds unsafe values.
 */
export function causesOf(compiler: string[], others: string[]): string[] {
	const place = (problem: string) => problem.slice(0, problem.indexOf(" "));
	const file = (problem: string) => place(problem).replace(/:\d+$/, "");
	const syntax = compiler.filter((problem) => /^\S+ TS1\d{3}: /.test(problem));
	const unread = new Set(syntax.map(file));
	const untyped = new Set(compiler.map(place));
	return [
		...new Set([
			...compiler.filter((problem) => syntax.includes(problem) || !unread.has(file(problem))),
			...others.filter(
				(problem) =>
					!unread.has(file(problem)) &&
					!(compiler.length > 0 && /error typed|type error|be resolved/.test(problem)) &&
					!(untyped.has(place(problem)) && problem.includes("@typescript-eslint/strict-boolean-expressions")),
			),
		]),
	];
}

export function biomeProblems(output: string, root: string): string[] {
	return [...output.matchAll(/^::error title=([^,\n]*),file=([^,\n]+),line=(\d+)[^\n]*?::(.*)$/gm)].map(
		([, title, file = "", line, message]) =>
			`${path.relative(root, path.resolve(root, file)).split(path.sep).join("/")}:${line} biome(${title}): ${message}`,
	);
}

function format(files: string[], root: string): Promise<string[]> {
	return new Promise((resolve) => {
		const biome = spawn(
			"biome",
			["check", "--write", "--reporter=github", "--no-errors-on-unmatched", "--files-ignore-unknown=true", ...files],
			{ shell: process.platform === "win32", stdio: ["ignore", "pipe", "ignore"] },
		);
		let output = "";
		biome.stdout.setEncoding("utf8").on("data", (chunk: string) => {
			output += chunk;
		});
		biome.on("error", () => resolve([]));
		biome.on("close", () => resolve(biomeProblems(output, root)));
	});
}

async function lint(
	files: string[],
	root: string,
	formatted: Promise<unknown>,
): Promise<{ results: Linted[]; fixed: string[] }> {
	if (process.env.BASEPLATE_ESLINT_SERVER !== "0") {
		await formatted;
		const served = await lintViaServer(root, files);
		if (served !== undefined) return served;
	}
	const { ESLint } = await import("eslint");
	const fixed = new Set<string>();
	const eslint = new ESLint({
		fix: (message) => {
			const apply = fixable(message.ruleId, false);
			if (apply && message.ruleId !== null) fixed.add(message.ruleId);
			return apply;
		},
		warnIgnored: false,
	});
	await eslint.calculateConfigForFile(files[0] ?? "");
	await formatted;
	const results = await eslint.lintFiles(files);
	await ESLint.outputFixes(results);
	return { results, fixed: [...fixed] };
}

/** Says which of ESLint's fixes changed what the agent wrote, some of which change what code does. */
export function fixedNote(rules: string[]): string[] {
	return rules.length === 0
		? []
		: [
				`ESLint rewrote parts of what you just wrote, for ${rules.join(", ")}: read the file again before you edit it, and check the rewrite does what you meant.`,
			];
}

/**
 * The compiler's errors, one `file:line code: message` each: Sloptor's (`error[TS2322]: …` over
 * `╭▸ src/a.ts:3:5`), or rbxtsc's, which reads as tsc's (`src/a.ts:3:5 - error TS2322: …`).
 */
export function compilerProblems(output: string): string[] {
	const lines = stripVTControlCharacters(output).split(/\r?\n/);
	return lines.flatMap((line, index) => {
		// TypeScript suggests adding JavaScript's own names with `lib`, but Roblox has none of them.
		const error = /^error\[([^\]]+)\]: (.*?)(?: Do you need to change your target library\?.*)?$/.exec(line);
		if (error !== null) {
			const at = /^\s*╭▸\s+(\S+?):(\d+):\d+/.exec(lines[index + 1] ?? "");
			return [`${at === null ? "" : `${at[1]}:${at[2]} `}${error[1]}: ${error[2]}`];
		}
		const tsc = /^(\S+?):(\d+):\d+ - error (.+?): (.*)$/.exec(line);
		return tsc === null ? [] : [`${tsc[1]}:${tsc[2]} ${tsc[3]}: ${tsc[4]}`];
	});
}

const clipped = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max)}\n…`);

/** The compiler's errors in files the agent didn't just write, which the type check of the whole game found too. */
export function othersNote(problems: string[]): string[] {
	if (problems.length === 0) return [];
	const shown = problems.slice(0, MAX_PROBLEMS);
	if (problems.length > MAX_PROBLEMS) shown.push(`...and ${problems.length - MAX_PROBLEMS} more`);
	return [
		`The type check covers the whole game, and also fails in files you didn't just write, maybe because of this change:\n${shown.join("\n")}`,
	];
}

/** The compile's output when it fails. */
function typeCheck(): Promise<string | undefined> {
	return new Promise((resolve) => {
		const child = spawn("mise", ["run", "--quiet", "compile"], {
			shell: process.platform === "win32",
			stdio: ["ignore", "pipe", "pipe"],
		});
		let text = "";
		child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
			text += chunk;
		});
		child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			text += chunk;
		});
		child.on("error", () => resolve(undefined));
		child.on("close", (code) => resolve(code === 0 ? undefined : text.trim()));
	});
}

function output(command: string, args: string[], stream: "stdout" | "stderr" | "both"): Promise<string> {
	return new Promise((resolve) => {
		const child = spawn(command, args, { shell: process.platform === "win32", stdio: ["ignore", "pipe", "pipe"] });
		let text = "";
		const take = (chunk: string) => {
			text += chunk;
		};
		if (stream !== "stderr") child.stdout.setEncoding("utf8").on("data", take);
		if (stream !== "stdout") child.stderr.setEncoding("utf8").on("data", take);
		child.on("error", () => resolve(""));
		child.on("close", () => resolve(text));
	});
}

/** A hand-written Luau module or an end-to-end test: formatted, linted and type-checked as the check does. */
async function luauProblems(files: string[], root: string, model: GameModel, types: boolean): Promise<string[]> {
	if (files.length === 0) return [];
	const unparsed = model.tools.stylua ? styluaProblems(await output("stylua", files, "stderr"), root) : [];
	const linted = files.filter(
		(file) => under([...model.roots, ...model.tests], file) && !unparsed.some((p) => p.startsWith(`${file}:`)),
	);
	const problems = [...unparsed];
	if (linted.length === 0) return problems;
	if (model.tools.selene) {
		seleneLibrary();
		problems.push(
			...seleneProblems(await output("selene", ["--display-style=json2", "--no-summary", ...linted], "stdout")),
		);
	}
	if (types) {
		const analyzed = await output("node", [".baseplate/tooling/scripts/luau.ts", "analyze"], "both");
		problems.unshift(...luauLspLines(analyzed, linted));
	}
	return problems;
}

/**
 * The skills to name for these written files. Claude Code, Cursor and Copilot load the path rules in
 * .claude/rules (and their copies) themselves, but only when their own tools touch a file: a file a
 * shell command wrote (`cat > file <<EOF`) loads none, and Codex and Gemini CLI have no such rules.
 */
function skillNotes(root: string, files: string[], payload: Payload, shell: boolean): string[] {
	const native = !shell && process.argv[3] !== "codex" && formatArg(process.argv[2]) !== "gemini";
	const command = toolInput(payload).command;
	if (native) return [];
	const read = shell && typeof command === "string" ? skillsRead(command) : [];
	const notes = newSkills(root, files, sessionOf(payload), read);
	if (notes.length === 0) return [];
	const readBefore = new Set(skillsReadIn(payload.transcript_path));
	return notes.filter((skill) => !readBefore.has(skill)).map(skillNote);
}

if (import.meta.main) {
	let payload: Payload = {};
	try {
		payload = JSON.parse(fs.readFileSync(0, "utf8")) as Payload;
	} catch {}
	const start = payload.cwd ?? payload.workspace_roots?.[0] ?? process.cwd();
	const root = projectRoot(start);
	if (root === undefined) process.exit(0);
	const replyFormat = formatArg(process.argv[2]);
	const shell = isShell(payload);
	let written: string[];
	let raw: string[];
	let overwritten: string[] = [];
	let moved = false;
	if (shell) {
		const input = toolInput(payload);
		const command = typeof input.command === "string" ? input.command : (payload.command ?? "");
		const since = shellStarted(root);
		if (since === undefined) process.exit(0);
		raw = writtenSince(root, since);
		// What a checkout, pull or merge brings in is someone else's work.
		if (changesTree(command)) process.exit(0);
		if (raw.length > 0) noteWrites(root);
		if (runsCheck(command)) {
			const covered = filesToCheck(raw, root, root).filter((file) => fs.existsSync(path.join(root, file)));
			const ran =
				covered.length === 0
					? []
					: [
							`This command ran the check, which covers the ${covered.length === 1 ? "file" : `${covered.length} files`} it wrote, so the edit hook left ${covered.length === 1 ? "it" : "them"} to it.`,
						];
			const output = editedOutput(replyFormat, [], [...skillNotes(root, raw, payload, true), ...ran]);
			if (output !== undefined) console.log(JSON.stringify(output));
			process.exit(0);
		}
		overwritten = generatedWrites(command, raw);
		written = filesToCheck(raw, root, root);
		moved = movesFiles(command);
	} else {
		raw = editedFiles(payload).map((file) => path.relative(root, path.resolve(start, file)).split(path.sep).join("/"));
		if (raw.length > 0) noteWrites(root);
		written = filesToCheck(raw, root, root);
	}
	const locked = [...overwritten, ...lockTools(root, raw)];
	const notes = skillNotes(root, raw, payload, shell);
	// Who type-checks a write: Claude Code's language server sees what its edit tools write; nothing
	// does for a shell command, Codex's apply_patch or the other tools' edits.
	const wantsTypes =
		shell ||
		replyFormat !== "claude" ||
		(payload.tool_name ?? payload.toolName) === "apply_patch" ||
		process.argv[3] === "codex" ||
		!languageServerOn(root);
	const files = written.filter((file) => fs.existsSync(path.join(root, file)));
	if (files.length === 0 && !(moved && wantsTypes)) {
		const reply = editedOutput(replyFormat, locked, notes);
		if (reply !== undefined) console.log(JSON.stringify(reply));
		process.exit(0);
	}
	const model = gameModel(root);
	const roots = model.roots;
	const typeChecks = wantsTypes && (moved || files.some((file) => lints(file, roots)));
	process.chdir(root);
	installPackages(root, 20_000);
	useTools(root);

	const luau = files.filter((file) => LUAU.test(file));
	const scripts = files.filter((file) => !LUAU.test(file));
	// No language server reads a Luau file in a TypeScript game.
	const luauChecked = luauProblems(luau, root, model, true);
	const formatted = scripts.length === 0 ? Promise.resolve([]) : format(scripts, root);
	const problems: string[] = [];
	const linted = scripts.filter((file) => lints(file, roots));
	try {
		const { results, fixed } = linted.length === 0 ? { results: [], fixed: [] } : await lint(linted, root, formatted);
		const unparsed = results.filter((r) => r.messages.some((m) => m.fatal === true)).map((r) => relative(r.filePath));
		problems.push(...(await formatted).filter((p) => !unparsed.some((file) => p.startsWith(`${file}:`))));
		problems.push(...results.flatMap(eslintProblems));
		notes.push(...fixedNote(fixed));
	} catch {
		problems.push(...(await formatted));
	}
	// After the formatting and fixes, so their lines are the files' as they are now.
	const [sources, failed] = await Promise.all([
		writtenSourceProblems(root, linted),
		typeChecks ? typeCheck() : undefined,
	]);
	problems.push(...sources, ...(await luauChecked));
	let others: string[] = [];
	if (failed !== undefined) {
		const found = compilerProblems(failed);
		const own = found.filter((problem) => files.some((file) => problem.startsWith(`${file}:`)));
		others = found.filter((problem) => !own.includes(problem));
		problems.splice(0, problems.length, ...causesOf(own, problems));
		notes.push(...othersNote(others));
		if (found.length === 0) notes.push(`\`mise run compile\` fails:\n${clipped(failed, 4000)}`);
	}
	problems.unshift(...locked);
	const hints = hintsFor([...problems, ...others].join("\n"), mappedIn(model));
	if (problems.length > 0) problems.push(...hints);
	else notes.push(...hints);
	const reply = editedOutput(replyFormat, problems, notes);
	if (reply !== undefined) console.log(JSON.stringify(reply));
}
