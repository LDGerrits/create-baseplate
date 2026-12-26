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

export const TEST_HELP = `mise run test                    every spec and end-to-end test, offline in r-engine
mise run test <path>...          those whose path matches a regex, such as shop or tests/e2e/shop
mise run test -t <name>          the specs' tests whose name matches a regex; with a path, those in it
mise run test --engine-specs     each *.engine.spec offline, to see which pass in r-engine now
mise run test --profile <path>   end-to-end tests alone, and where each one's script time goes

A failure always prints in full, with what the game printed, so there is no --verbose to add.
mise run doc testing says which kind of test fits what.`;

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
				// Agents add it, and it would show nothing more.
				verbose: { type: "boolean" },
			},
		});
	} catch (error) {
		const option = /'((?:-\w, )?-[^' ]+)/.exec((error as Error).message)?.[1] ?? "";
		throw new Error(
			(error as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
				? `Unknown option ${option}: use a path pattern, -t <name pattern>, --testPathPattern, --engine-specs or --profile (mise run test --help)`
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

const COMMON = new Set(
	"src tests e2e client server shared common projects spec engine luau lua ts tsx index init".split(" "),
);
const wordsOf = (text: string) =>
	text
		.replace(/([a-z\d])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.split(/[^a-z\d]+/)
		.filter((word) => word.length > 1 && !COMMON.has(word));

/** The paths that share a word with a filter that matched none, those that share most first. */
export function nearest(filter: string, paths: string[]): string[] {
	const wanted = [...new Set(wordsOf(filter))];
	const shares = (one: string, other: string) => one.startsWith(other) || other.startsWith(one);
	const scored = paths.map((at) => {
		const words = wordsOf(at);
		return { at, score: wanted.filter((word) => words.some((one) => shares(one, word))).length };
	});
	return scored
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score || (a.at < b.at ? -1 : 1))
		.map(({ at }) => at);
}

/** What to say when nothing matches: `paths` are all there are, `matched` those that the path pattern finds. */
export function noMatch({ testPathPattern, testNamePattern }: TestArgs, paths: string[], matched: number): string {
	if (testNamePattern !== undefined && matched > 0)
		return `✗ No spec has a test whose name matches \`${testNamePattern}\`, in ${matched} spec file${matched === 1 ? "" : "s"}. -t looks at what its \`describe\` and \`test\` say, and an end-to-end test has no such name.`;
	const near = nearest(testPathPattern ?? "", paths);
	const more = near.length > SHOWN ? `, and ${near.length - SHOWN} more` : "";
	return `✗ No spec or end-to-end test has a path that matches \`${testPathPattern}\`. ${
		near.length > 0
			? `The nearest: ${near.slice(0, SHOWN).join(", ")}${more}.`
			: "None has a word of it either, so nothing tests that by itself."
	} \`mise run test\` runs them all.`;
}

const SHOWN = 5;

/** What each spec costs to run, by its path in the game, in seconds of r-engine's work clock. */
export type Work = ReadonlyMap<string, number>;

// Specs of less take about as long in one engine as in two: each engine loads the game's code anew.
const WORTH_AN_ENGINE = 0.5;

/** The work of each of these specs, one that isn't known counting as the average; none when all are unknown. */
function workOf(instances: string[], work: Work): Map<string, number> | undefined {
	const known = instances.flatMap((instance) => work.get(instance) ?? []);
	if (known.length === 0) return undefined;
	const average = known.reduce((sum, one) => sum + one, 0) / known.length;
	return new Map(instances.map((instance) => [instance, work.get(instance) ?? average]));
}

/** How many engines share the specs: as many as their work is worth, without one that waits for the longest spec. */
export function enginesFor(instances: string[], work: Work, cores: number, ci: boolean): number {
	const each = [...(workOf(instances, work)?.values() ?? [])];
	const sum = each.reduce((all, one) => all + one, 0);
	const worth =
		sum > 0 ? Math.min(Math.ceil(sum / WORTH_AN_ENGINE), Math.ceil(sum / Math.max(...each))) : instances.length / 20;
	return Math.max(1, Math.min(4, Math.floor(worth), Math.floor(cores / (ci ? 2 : 3))));
}

/** The specs in this many groups of about as much work, the heaviest first; by name when their work isn't known. */
export function divided(instances: string[], parts: number, work: Work): string[][] {
	const groups = Array.from({ length: parts }, () => ({ specs: [] as string[], work: 0 }));
	const byName = [...instances].sort();
	const each = workOf(byName, work);
	if (each === undefined) return groups.map((_, part) => byName.filter((_, at) => at % parts === part));
	for (const [spec, cost] of [...each].sort(([, a], [, b]) => b - a)) {
		const least = groups.reduce((a, b) => (b.work < a.work ? b : a));
		least.specs.push(spec);
		least.work += cost;
	}
	return groups.map(({ specs }) => specs);
}

/**
 * What tells Jest which specs each engine runs. The first leaves out those of the others, rather than naming its own,
 * so a spec that isn't in `groups` still runs. None runs those in `skipped`.
 */
export function inParts(
	groups: string[][],
	skipped: string[] = [],
): { testPathPattern?: string; leaveOut?: string[] }[] {
	return groups.map((group, part) =>
		part === 0
			? { leaveOut: [...groups.slice(1).flat(), ...skipped].map(pathPatternOf) }
			: { testPathPattern: group.map(pathPatternOf).join("|") },
	);
}

export function e2eSelected(file: string, filter: TestArgs): boolean {
	if (filter.testNamePattern !== undefined) return false;
	return filter.testPathPattern === undefined || new RegExp(filter.testPathPattern).test(file);
}
