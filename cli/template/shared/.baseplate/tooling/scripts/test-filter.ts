import util from "node:util";

export interface TestArgs {
	project?: string;
	testPathPattern?: string;
	testNamePattern?: string;
}

export function parseTestArgs(args: string[]): TestArgs {
	let parsed: { values: { testNamePattern?: string; testPathPattern?: string[] }; positionals: string[] };
	try {
		parsed = util.parseArgs({
			args,
			allowPositionals: true,
			options: { testNamePattern: { type: "string", short: "t" }, testPathPattern: { type: "string", multiple: true } },
		});
	} catch (error) {
		const option = /'((?:-\w, )?-[^' ]+)/.exec((error as Error).message)?.[1] ?? "";
		throw new Error(
			(error as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
				? `Unknown option ${option}: use a path pattern, -t <name pattern> or --testPathPattern`
				: `${option} needs a value`,
		);
	}
	const { values, positionals } = parsed;
	const result: TestArgs = {};
	const project = positionals.findLast((arg) => arg.endsWith(".project.json"));
	if (project !== undefined) result.project = project;
	const paths = [...positionals.filter((arg) => !arg.endsWith(".project.json")), ...(values.testPathPattern ?? [])];
	if (paths.length > 0) result.testPathPattern = paths.join("|");
	if (values.testNamePattern !== undefined) result.testNamePattern = values.testNamePattern;
	return result;
}

export function e2eSelected(file: string, filter: TestArgs): boolean {
	if (filter.testNamePattern !== undefined) return false;
	return filter.testPathPattern === undefined || new RegExp(filter.testPathPattern).test(file);
}
