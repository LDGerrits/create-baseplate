import { stripVTControlCharacters } from "node:util";
import { type GameModel, mappedIn } from "../lib/game.ts";
import {
	answerInTime,
	capped,
	enter,
	format,
	formatLuau,
	forNow,
	LUAU,
	lintLuau,
	readEdit,
	relativeTo,
	reply,
	under,
} from "./edit.ts";
import { createLinter, fixable, type Lint, type Linted, lintViaServer } from "./eslint-server.ts";
import { hintsFor } from "./hints.ts";
import { luauLspLines } from "./luau-problems.ts";
import { outputOf } from "./output.ts";
import { modelWith, writtenSourceProblems } from "./source-problems.ts";

function eslintProblems(root: string, { filePath, messages }: Linted): string[] {
	return messages
		.filter((m) => !fixable(m.ruleId, true) || fixable(m.ruleId, false))
		.map((m) => `${relativeTo(root, filePath)}:${m.line} ${m.ruleId ?? "error"}: ${m.message}`);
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
	// ESLint's message on a reserved name says which name it is.
	const reserved = new Set(
		others.filter((problem) => problem.includes(" roblox-ts/no-invalid-identifier: ")).map(place),
	);
	return [
		...new Set([
			...compiler.filter(
				(problem) =>
					(syntax.includes(problem) || !unread.has(file(problem))) &&
					!(problem.includes(" noReservedIdentifier: ") && reserved.has(place(problem)) && !unread.has(file(problem))),
			),
			...others.filter(
				(problem) =>
					!unread.has(file(problem)) &&
					!(compiler.length > 0 && /error typed|type error|be resolved/.test(problem)) &&
					!(untyped.has(place(problem)) && /@typescript-eslint\/(strict-boolean-expressions|no-unsafe-)/.test(problem)),
			),
		]),
	];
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
	return [
		`The type check covers the whole game, and also fails in files you didn't just write, maybe because of this change:\n${capped(problems).join("\n")}`,
	];
}

/** The compile's output when it fails. */
async function typeCheck(): Promise<string | undefined> {
	const { status, text } = await outputOf("mise", ["run", "--quiet", "compile"]);
	return status === 0 || status === undefined ? undefined : text.trim();
}

/** ESLint's results for the formatted files, from its server or, when that doesn't answer, from here. */
async function lint(files: string[], root: string, formatted: Promise<unknown>): Promise<Lint> {
	if (files.length === 0) return { results: [], fixed: [], rewrote: [], further: [] };
	if (process.env.BASEPLATE_ESLINT_SERVER !== "0") {
		await formatted;
		const served = await lintViaServer(root, files);
		if (served !== undefined) return served;
	}
	const linter = await createLinter();
	await linter.load(files[0] ?? "");
	await formatted;
	return linter.lint(files, "edit", "all");
}

/** `mise run lint`: what is wrong with these files as they are, after the fixes an edit gets. */
export async function lintProblems(
	files: string[],
	root: string,
	model: GameModel,
): Promise<{ problems: string[]; notes: string[] }> {
	const scripts = files.filter((file) => !LUAU.test(file));
	const { results, fixed } = model.tools.eslint
		? await lint(scripts, root, Promise.resolve())
		: { results: [], fixed: [] };
	const [sources, luau] = await Promise.all([
		writtenSourceProblems(files),
		lintLuau(
			files.filter((file) => LUAU.test(file)),
			model,
		),
	]);
	return {
		problems: [...results.flatMap((result) => eslintProblems(root, result)), ...luau, ...sources],
		notes: [
			...(fixed.length > 0 ? [`ESLint fixed what it could, for ${fixed.join(", ")}.`] : []),
			...(scripts.length > 0 && !model.tools.eslint
				? ["This project has no ESLint config, so ESLint didn't run."]
				: []),
		],
	};
}

/** Hand-written modules and end-to-end tests, type-checked too: no language server reads them in a TypeScript game. */
async function luauProblems(files: string[], root: string, model: GameModel): Promise<string[]> {
	const { unread, code } = await formatLuau(files, root, model);
	if (code.length === 0) return unread;
	const [linted, analyzed] = await Promise.all([
		lintLuau(code, model),
		outputOf("node", [".baseplate/tooling/scripts/luau.ts", "analyze"]),
	]);
	return [...luauLspLines(analyzed.text, code), ...unread, ...linted];
}

if (import.meta.main) {
	const edit = readEdit();
	if (edit !== undefined && edit.files.length === 0 && !(edit.moved && edit.wantsTypes)) {
		reply(edit.problems, edit.notes);
	} else if (edit !== undefined) {
		const { root, files, notes } = edit;
		enter(root);
		const found: string[] = [];
		answerInTime(() => [...edit.problems, ...found], notes);
		const model = modelWith(root, files);
		const scripts = files.filter((file) => !LUAU.test(file));
		const linted = scripts.filter((file) => under(model.roots, file) && /\.tsx?$/.test(file));
		const luau = luauProblems(
			files.filter((file) => LUAU.test(file)),
			root,
			model,
		);
		const formatted = format(scripts, root);
		try {
			const { results, fixed } = await lint(linted, root, formatted);
			const unparsed = results
				.filter((result) => result.messages.some((m) => m.fatal === true))
				.map((result) => relativeTo(root, result.filePath));
			found.push(...(await formatted).filter((p) => !unparsed.some((file) => p.startsWith(`${file}:`))));
			found.push(...results.flatMap((result) => eslintProblems(root, result)));
			notes.push(...fixedNote(fixed));
		} catch {
			found.push(...(await formatted));
		}
		// After the formatting and fixes, so their lines are the files' as they are now.
		const [sources, failed] = await Promise.all([
			writtenSourceProblems(linted),
			edit.wantsTypes && (edit.moved || linted.length > 0) ? typeCheck() : undefined,
		]);
		found.push(...sources, ...(await luau));
		const compiler = compilerProblems(failed ?? "");
		const own = compiler.filter((problem) => files.some((file) => problem.startsWith(`${file}:`)));
		const others = forNow(compiler.filter((problem) => !own.includes(problem)));
		notes.push(...othersNote(others));
		if (failed !== undefined && compiler.length === 0)
			notes.push(`\`mise run compile\` fails:\n${clipped(failed, 4000)}`);
		const problems = forNow([...edit.problems, ...(failed === undefined ? found : causesOf(own, found))]);
		const hints = hintsFor([...problems, ...others].join("\n"), mappedIn(model));
		(problems.length > 0 ? problems : notes).push(...hints);
		reply(problems, notes);
	}
}
