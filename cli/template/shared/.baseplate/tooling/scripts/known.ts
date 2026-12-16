// What a step reports, file by file, so the check can let through the problems a project already had
// (`check.known` in .baseplate/project.json) and fail on any more. Each reader returns undefined for
// output it can't account for line by line, such as a crash or a config error, which then fails the
// step as it is.
import { stripVTControlCharacters } from "node:util";

export interface Problem {
	file: string;
	text: string;
}

export interface Read {
	problems: Problem[];
	/** Lines about the problems as a whole, such as a hint. */
	notes: string[];
}

export type Reader = (output: string) => Read | undefined;

const slashed = (file: string) => file.replaceAll("\\", "/").replace(/^\.\//, "");

const linesOf = (output: string) =>
	stripVTControlCharacters(output)
		.split(/\r?\n/)
		.filter((line) => line.trim() !== "");

const found = (problems: Problem[], notes: string[] = []) => (problems.length === 0 ? undefined : { problems, notes });

// A script the project mounts has its instance after its path: `src/a.server.luau [game/…/a](2,1)`.
const LUAU_PROBLEM = /^(.+?\.luau?)(?: \[.*?\])?\(\d+,\d+\): \w+: /;
const ANY_PROBLEM = /\(\d+,\d+\): \w+: /;
const LUAU_FAILURE = /^(\[ERROR\]|Cannot get |Failed to |Sourcemap parsing failed|[^ \t]*\.luaurc: )/;

/** `luau-lsp analyze`. A type error's message can go on for several lines. */
export const luauLspProblems: Reader = (output) => {
	const problems: Problem[] = [];
	const notes: string[] = [];
	let open: Problem | undefined;
	for (const line of linesOf(output)) {
		const file = LUAU_PROBLEM.exec(line)?.[1];
		if (LUAU_FAILURE.test(line)) return undefined;
		if (file !== undefined) {
			open = { file: slashed(file), text: line };
			problems.push(open);
		} else if (line.startsWith("── ")) {
			open = undefined;
		} else if (line.startsWith("Hint: ")) {
			notes.push(line);
			open = undefined;
		} else if (open !== undefined && !ANY_PROBLEM.test(line)) {
			open.text += `\n${line}`;
		} else {
			return undefined;
		}
	}
	return found(problems, notes);
};

/** `selene --display-style=quiet`, which ends with its totals. */
export const seleneProblems: Reader = (output) => {
	const lines = linesOf(output);
	const end = lines.indexOf("Results:");
	if (end === -1) return undefined;
	const total = lines
		.slice(end + 1)
		.reduce((sum, line) => sum + Number(/^(\d+) (errors|warnings|parse errors)$/.exec(line)?.[1] ?? Number.NaN), 0);
	const problems: Problem[] = [];
	for (const line of lines.slice(0, end)) {
		const file = /^(.+?):\d+:\d+: (error|warning)\[\w+\]: /.exec(line)?.[1];
		if (file === undefined) return undefined;
		problems.push({ file: slashed(file), text: line });
	}
	return total === problems.length ? found(problems) : undefined;
};

/** The top-level JSON values in `text`, which StyLua writes with or without a line break between them. */
function jsonValues(text: string): unknown[] | undefined {
	const values: unknown[] = [];
	let depth = 0;
	let start = 0;
	let quoted = false;
	for (let at = 0; at < text.length; at++) {
		const char = text[at] ?? "";
		if (quoted) {
			if (char === "\\") at++;
			else if (char === '"') quoted = false;
		} else if (char === "{" || char === "[") {
			if (depth++ === 0) start = at;
		} else if (depth === 0) {
			if (char.trim() !== "") return undefined;
		} else if (char === '"') {
			quoted = true;
		} else if (char === "}" || char === "]") {
			if (--depth > 0) continue;
			try {
				values.push(JSON.parse(text.slice(start, at + 1)));
			} catch {
				return undefined;
			}
		}
	}
	return depth === 0 ? values : undefined;
}

interface StyluaValue {
	file?: string;
	mismatches?: { original_start_line: number }[];
	type?: string;
	filename?: string;
	message?: string;
}

/** `stylua --check --output-format=json`: a problem is one stretch of a file it would rewrite. */
export const styluaProblems: Reader = (output) => {
	const values = jsonValues(output);
	if (values === undefined) return undefined;
	const problems: Problem[] = [];
	for (const value of values.flat() as StyluaValue[]) {
		if (value.file !== undefined && value.mismatches !== undefined) {
			const file = slashed(value.file);
			for (const { original_start_line } of value.mismatches) {
				problems.push({ file, text: `${file}:${original_start_line + 1}: not formatted as StyLua writes it` });
			}
		} else if (value.type === "parse_error" && value.filename !== undefined) {
			const file = slashed(value.filename);
			problems.push({ file, text: `${file}: ${value.message ?? "StyLua can't parse it"}` });
		} else {
			return undefined;
		}
	}
	return found(problems);
};

/** Reads `lines` of one problem each, followed by a line giving how many there were. */
function totalled(output: string, problem: RegExp, total: RegExp): Read | undefined {
	const lines = linesOf(output);
	const count = Number(total.exec(lines.pop() ?? "")?.[1]);
	const problems: Problem[] = [];
	for (const line of lines) {
		const file = problem.exec(line)?.[1];
		if (file === undefined) return undefined;
		problems.push({ file: slashed(file), text: line });
	}
	return count === problems.length ? found(problems) : undefined;
}

/** editor.ts. An error in a config file, such as tsconfig.json, isn't one a file's count can hold. */
export const editorProblems: Reader = (output) =>
	totalled(output, /^(.+?\.(?:luau?|tsx?)):\d+:\d+: /, /^(\d+) errors? the editor shows/);

/** lint.ts, ESLint's results. */
export const lintProblems: Reader = (output) => totalled(output, /^(.+?):\d+ {2}/, /^✖ (\d+) problems?$/);

/** check-sources.ts: one problem a line, each starting with the file it is in. */
export const sourceProblems: Reader = (output) => {
	const problems: Problem[] = [];
	for (const line of linesOf(output)) {
		const file = /^([^:]*\.(?:luaurc|luau|lua|tsx|ts|json|toml|lock|yaml))(?::\d+)?: /.exec(line)?.[1];
		if (file === undefined) return undefined;
		problems.push({ file: slashed(file), text: line });
	}
	return found(problems);
};

export function countByFile(problems: Problem[]): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const { file } of problems) counts[file] = (counts[file] ?? 0) + 1;
	return counts;
}

const plural = (count: number) => `${count} problem${count === 1 ? "" : "s"}`;

/** Passes when no file has more problems than `known` records for it; else reports the files that do. */
export function judge(
	{ problems, notes }: Read,
	known: Record<string, number>,
): { ok: true; allowed: number } | { ok: false; report: string } {
	const over = Object.entries(countByFile(problems)).filter(([file, count]) => count > (known[file] ?? 0));
	if (over.length === 0) return { ok: true, allowed: problems.length };
	const report = over.flatMap(([file, count]) => [
		`${file}: ${plural(count)}, ${known[file] === undefined ? "and none" : known[file]} recorded`,
		...problems.filter((problem) => problem.file === file).map((problem) => problem.text),
	]);
	return {
		ok: false,
		report: [
			...report,
			...notes,
			"Fix what is new: only the problems recorded in .baseplate/project.json's check.known pass. `mise run check --include-off` shows those too.",
		].join("\n"),
	};
}
