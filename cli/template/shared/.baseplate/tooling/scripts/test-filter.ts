import util from "node:util";

export interface TestArgs {
	project?: string;
	testPathPattern?: string;
	testNamePattern?: string;
	/** Run the `*.engine.spec`s instead, each alone, to see which pass in r-engine now. */
	engineSpecs?: boolean;
	/** Run the end-to-end tests alone, and write where each one's script time went. */
	profile?: boolean;
	/** The specs that another engine runs, or none does, as patterns. */
	leaveOut?: string[];
}

export function parseTestArgs(args: string[]): TestArgs {
	let parsed: {
		values: { testNamePattern?: string; testPathPattern?: string[]; "engine-specs"?: boolean; profile?: boolean };
		positionals: string[];
	};
	try {
		parsed = util.parseArgs({
			args,
			allowPositionals: true,
			options: {
				testNamePattern: { type: "string", short: "t" },
				testPathPattern: { type: "string", multiple: true },
				"engine-specs": { type: "boolean" },
				profile: { type: "boolean" },
			},
		});
	} catch (error) {
		const option = /'((?:-\w, )?-[^' ]+)/.exec((error as Error).message)?.[1] ?? "";
		throw new Error(
			(error as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
				? `Unknown option ${option}: use a path pattern, -t <name pattern>, --testPathPattern, --engine-specs or --profile`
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
	if (values["engine-specs"] === true) result.engineSpecs = true;
	if (values.profile === true) {
		if (result.engineSpecs === true || result.testNamePattern !== undefined) {
			throw new Error(
				"--profile runs end-to-end tests: pick one by its path, as in `mise run test --profile e2e/coins`",
			);
		}
		result.profile = true;
	}
	return result;
}

/**
 * The path pattern for Jest, which knows a spec by its place in the game alone: the specs whose file
 * matches are added by that, without the service, which Jest leaves out for ReplicatedStorage.
 * `specs` gives each spec's file by its instance path.
 */
export function jestPathPattern(pattern: string, specs: Iterable<[instance: string, file: string]>): string {
	const wanted = new RegExp(pattern);
	const byFile = [...specs].filter(([, file]) => wanted.test(file)).map(([instance]) => pathPatternOf(instance));
	return [pattern, ...byFile].join("|");
}

function pathPatternOf(instance: string): string {
	const below = instance.slice(instance.indexOf(".") + 1).replace(/[$()*+?[\\\]^{|}]/g, "\\$&");
	return `${below.replaceAll(".", "[/.]")}$`;
}

/**
 * How many engines share the specs of a whole run. One spec can take half a big game's time, so more would wait for
 * that one, and each costs most of a second to start.
 */
export const enginesFor = (specs: number, cores: number, ci: boolean) =>
	Math.max(1, Math.min(4, Math.floor(specs / 20), Math.floor(cores / (ci ? 2 : 3))));

/**
 * The specs of a whole run in this many parts. The first leaves out those of the others, rather than naming its own,
 * so a spec that isn't in `instances` still runs. None runs those in `skipped`.
 */
export function inParts(
	instances: string[],
	parts: number,
	skipped: string[] = [],
): { testPathPattern?: string; leaveOut?: string[] }[] {
	const patterns = [...instances].sort().map(pathPatternOf);
	const of = (part: number) => patterns.filter((_, at) => at % parts === part);
	return Array.from({ length: parts }, (_, part) =>
		part === 0
			? { leaveOut: [...patterns.filter((_, at) => at % parts !== 0), ...skipped.map(pathPatternOf)] }
			: { testPathPattern: of(part).join("|") },
	);
}

export function e2eSelected(file: string, filter: TestArgs): boolean {
	if (filter.testNamePattern !== undefined) return false;
	return filter.testPathPattern === undefined || new RegExp(filter.testPathPattern).test(file);
}
