// The Luau tools' problems as the edit hooks hand them over: one `file:line tool: message` each.
import path from "node:path";
import { luauLspProblems } from "../scripts/known.ts";

export function styluaProblems(output: string, root: string): string[] {
	const problems: string[] = [];
	for (const [, file = "", detail = ""] of output.matchAll(
		/could not format file (.+?): error parsing:\s*\n((?:\s+- .*\n?)*)/g,
	)) {
		const name = path.relative(root, path.resolve(root, file)).split(path.sep).join("/");
		for (const [, message = "", line = "", expected = ""] of detail.matchAll(/- (.*?) \((\d+):\d+ to [^)]*\)(.*)/g)) {
			problems.push(`${name}:${line} stylua: ${message.trim()}${expected.trimEnd()}`);
		}
	}
	return problems;
}

interface SeleneDiagnostic {
	type?: string;
	severity?: string;
	code?: string;
	message?: string;
	primary_label?: { filename?: string; span?: { start_line?: number } };
}

/** `selene --display-style=json2`. */
export function seleneProblems(output: string): string[] {
	return output.split(/\r?\n/).flatMap((line) => {
		let diagnostic: SeleneDiagnostic;
		try {
			diagnostic = JSON.parse(line) as SeleneDiagnostic;
		} catch {
			return [];
		}
		if (diagnostic.type !== "Diagnostic") return [];
		const file = (diagnostic.primary_label?.filename ?? "").split(path.sep).join("/");
		const at = (diagnostic.primary_label?.span?.start_line ?? 0) + 1;
		return [`${file}:${at} selene(${diagnostic.code ?? "error"}): ${diagnostic.message ?? ""}`];
	});
}

/**
 * `luau-lsp analyze`, whose problems read `src/a.luau [game/…/a](2,5): TypeError: …`, possibly over
 * several lines. Output it can't read, such as a missing tool, comes back line by line as it is.
 */
export function luauLspLines(output: string, files?: readonly string[]): string[] {
	const read = luauLspProblems(output);
	const lines = output.split(/\r?\n/);
	if (read === undefined) return lines.filter((line) => line.trim() !== "" && !line.startsWith("──"));
	const problems = read.problems
		.filter((problem) => files === undefined || files.includes(problem.file))
		.map(({ file, text }) => text.replace(/^.+?(?: \[.*?\])?\((\d+),\d+\): /, `${file}:$1 `));
	const hints = problems.length === 0 ? [] : lines.filter((line) => line.startsWith("Hint: "));
	return [...new Set([...problems, ...hints])];
}
