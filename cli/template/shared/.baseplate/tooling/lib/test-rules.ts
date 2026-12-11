import path from "node:path";

const CODE = /\.(luau?|tsx?)$/;
const RUN = /^(?:projects\/[^/]+\/)?tests\/e2e\/[^/]+\.luau$/;

/** Code under a tests folder that no run picks up: only the Luau files directly in tests/e2e run. */
export function strayTestErrors(files: string[], testDirs: string[]): string[] {
	return files
		.filter((file) => testDirs.some((dir) => file.startsWith(`${dir}/`)) && CODE.test(file) && !RUN.test(file))
		.map((file) => {
			const dir = testDirs.find((one) => file.startsWith(`${one}/`)) ?? "tests";
			const name = path.posix.basename(file).replace(CODE, "");
			return `${file}: only the .luau files directly in ${dir}/e2e/ run, so this one never does. Make it ${dir}/e2e/${name}.luau, or, for a unit test, a ${name}.spec beside the code it tests.`;
		});
}

// A test with no function, or an empty one. TypeScript's linter reports these itself.
const EMPTY = /\b(?:it|test)\s*\(\s*(["'])(?:(?!\1)[^\n\\]|\\.)*\1\s*(?:\)|,\s*function\s*\(\s*\)\s*end\s*,?\s*\))/g;

export function emptyTestErrors(file: string, source: string): string[] {
	if (!file.endsWith(".spec.luau")) return [];
	const lines = source.split("\n");
	return [...source.matchAll(EMPTY)].flatMap((match) => {
		const line = source.slice(0, match.index).split("\n").length;
		if (/^\s*--/.test(lines[line - 1] ?? "")) return [];
		return [`${file}:${line}: this test is empty, so it always passes: write it, or delete it.`];
	});
}
