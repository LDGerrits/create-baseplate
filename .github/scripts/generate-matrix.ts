import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_LANGUAGE, type Language, languages } from "../../cli/src/domain/add-ons/language.ts";
import { addOns, valuesOf } from "../../cli/src/domain/add-ons/questions.ts";

const WEIGHT_PER_ADD_ON = 0.05;
const EMPTY_WEIGHT = 0.6;

export type Answers = Record<string, string>;

export function generatorFor(language: Language) {
	const questions = addOns.map((addOn) => ({
		name: addOn.name,
		defaultValue: addOn.defaultValue,
		values: [addOn.defaultValue, ...valuesOf(addOn).filter((value) => value !== addOn.defaultValue)],
	}));

	const flagsOf = (answers: Answers): string =>
		[
			...(language === DEFAULT_LANGUAGE ? [] : [`--language ${language}`]),
			...questions
				.filter((question) => answers[question.name] !== question.defaultValue)
				.map((question) => `--${question.name} ${answers[question.name]}`),
		].join(" ");

	const combinations = questions.reduce<Answers[]>(
		(games, question) => games.flatMap((game) => question.values.map((value) => ({ ...game, [question.name]: value }))),
		[{}],
	);
	const recommended = combinations[0] ?? {};
	const everything = combinations.at(-1) ?? recommended;

	const matrices = {
		create: combinations,
		windows: [recommended, everything],
		macos: [recommended],
		wsl: [recommended],
		engine: [recommended, everything],
	};

	const weightOf = (answers: Answers) =>
		1 + WEIGHT_PER_ADD_ON * questions.filter((question) => answers[question.name] !== question.defaultValue).length;

	const emptyFlags = [...(language === DEFAULT_LANGUAGE ? [] : [`--language ${language}`]), "--start empty"].join(" ");

	// The defaults, then each other answer alone, and the empty project: what `mise run try --matrix` makes.
	const main = [
		...[
			recommended,
			...questions.flatMap((question) =>
				question.values.slice(1).map((value) => ({ ...recommended, [question.name]: value })),
			),
		].map(flagsOf),
		emptyFlags,
	];

	return { questions, flagsOf, weightOf, emptyFlags, matrices, main };
}

export const generators = Object.fromEntries(
	languages.map((language) => [language.value, generatorFor(language.value)]),
) as Record<Language, ReturnType<typeof generatorFor>>;

export type Job = "create" | "windows" | "macos" | "wsl" | "engine";

export const allMatrices = Object.fromEntries(
	(["create", "windows", "macos", "wsl", "engine"] as const).map((job) => [
		job,
		Object.values(generators).flatMap((generator) => [
			...generator.matrices[job].map(generator.flagsOf),
			...(job === "engine" ? [] : [generator.emptyFlags]),
		]),
	]),
) as Record<Job, string[]>;

// Runner minutes cost nothing here, so batches are small: a run takes as long as its longest one.
export const BATCH_SIZE = 3;
export const WINDOWS_BATCH_SIZE = 2;

export const MIN_NODE = (() => {
	const range = (
		JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../cli/package.json"), "utf8")) as {
			engines: { node: string };
		}
	).engines.node;
	const version = range.replace(/^>=\s*/, "");
	return version.split(".").length === 2 ? `${version}.0` : version;
})();

export interface Batch {
	name: string;
	language: Language;
	games: string[];
	template: boolean;
	node?: string;
}

export function batchesOf(
	language: Language,
	games: { flags: string; weight: number }[],
	{ size = BATCH_SIZE, template = false } = {},
): Batch[] {
	const count = Math.max(1, Math.ceil((games.length + (template ? 1 : 0)) / size));
	const bins = Array.from({ length: count }, (_, index) => ({
		games: [] as { flags: string; weight: number; order: number }[],
		load: template && index === 0 ? 1 : 0,
		size: template && index === 0 ? 1 : 0,
	}));
	const ordered = games
		.map((game, order) => ({ ...game, order }))
		.sort((a, b) => b.weight - a.weight || a.order - b.order);
	for (const game of ordered) {
		const open = bins.filter((bin) => bin.size < size);
		const lightest = open.reduce((a, b) => (b.load < a.load ? b : a));
		lightest.games.push(game);
		lightest.load += game.weight;
		lightest.size += 1;
	}
	return bins.map((bin, index) => ({
		name: count === 1 ? language : `${language} ${index + 1}/${count}`,
		language,
		games: bin.games.sort((a, b) => a.order - b.order).map((game) => game.flags),
		template: template && index === 0,
	}));
}

export type Event = "pull_request" | "push" | "schedule" | "workflow_dispatch";
export const events: Event[] = ["pull_request", "push", "schedule", "workflow_dispatch"];

export const isMarkdown = (file: string) => /\.md$/i.test(file);

export function docsOnly(files: string[]): boolean {
	return (
		files.length > 0 &&
		files.every((file) => {
			if (file.startsWith("cli/template/")) return false;
			return file.startsWith("www/") || isMarkdown(file);
		})
	);
}

// What a created game's code, packages and tools come from. Other files (workflows, the root's own
// dependencies, docs, repo scripts) can't change how a game behaves in the engine. `cli/package.json`
// holds the CLI's own dependencies, which write the games.
export function reachesGames(files: string[]): boolean {
	return (
		files.length === 0 ||
		files.some((file) => file.startsWith("cli/template/") || file.startsWith("cli/src/") || file === "cli/package.json")
	);
}

export interface Plan {
	create: Batch[];
	windows: Batch[];
	macos: Batch[];
	wsl: Batch[];
	engine: string[];
}

export function plan({
	event,
	headRef = "",
	changedFiles = [],
}: {
	event: Event;
	headRef?: string;
	changedFiles?: string[];
}): Plan {
	const pullRequest = event === "pull_request";
	// The release's pull request only adds the version and the changelog to a main that passed, and
	// main passes with them again before anything is published.
	const release = headRef.startsWith("changeset-release/");
	if (pullRequest && (release || docsOnly(changedFiles)))
		return { create: [], windows: [], macos: [], wsl: [], engine: [] };
	const extra = event === "schedule" || event === "workflow_dispatch";
	const batches = (job: Exclude<Job, "engine">, template = false) =>
		Object.entries(generators).flatMap(([language, generator]) =>
			batchesOf(
				language as Language,
				[
					...generator.matrices[job].map((game) => ({
						flags: generator.flagsOf(game),
						weight: generator.weightOf(game),
					})),
					{ flags: generator.emptyFlags, weight: EMPTY_WEIGHT },
				],
				{ size: job === "windows" ? WINDOWS_BATCH_SIZE : BATCH_SIZE, template },
			),
		);
	const oldNode: Batch[] = extra
		? [
				{
					name: `node ${MIN_NODE}`,
					language: "typescript",
					games: generators.typescript.matrices.macos.map(generators.typescript.flagsOf),
					template: false,
					node: MIN_NODE,
				},
			]
		: [];
	return {
		create: [...batches("create", true), ...oldNode],
		windows: batches("windows"),
		macos: extra ? batches("macos") : [],
		wsl: extra ? batches("wsl") : [],
		engine: !pullRequest || (headRef.startsWith("renovate/") && reachesGames(changedFiles)) ? allMatrices.engine : [],
	};
}

export function outputsOf(result: Plan): Record<string, string> {
	return {
		create: JSON.stringify({ include: result.create }),
		windows: JSON.stringify({ include: result.windows }),
		macos: JSON.stringify({ include: result.macos }),
		wsl: JSON.stringify({ include: result.wsl }),
		engine: JSON.stringify(result.engine),
		"run-create": String(result.create.length > 0),
		"run-windows": String(result.windows.length > 0),
		"run-macos": String(result.macos.length > 0),
		"run-wsl": String(result.wsl.length > 0),
		"run-engine": String(result.engine.length > 0),
	};
}

function describe(event: string, result: Plan): string {
	const lines = [`${event}:`];
	for (const [job, batches] of [
		["create", result.create],
		["windows", result.windows],
		["macos", result.macos],
		["wsl", result.wsl],
	] as const) {
		const games = batches.reduce((sum, batch) => sum + batch.games.length, 0);
		lines.push(`  ${job}: ${games} games in ${batches.length} jobs`);
		for (const batch of batches) {
			lines.push(`    ${batch.name}${batch.template ? " (+ template, corpus)" : ""}: ${batch.games.length}`);
			for (const game of batch.games) lines.push(`      ${game || "(no add-ons)"}`);
		}
	}
	lines.push(`  engine: ${result.engine.length} games in ${result.engine.length > 0 ? 1 : 0} job`);
	for (const game of result.engine) lines.push(`    ${game || "(no add-ons)"}`);
	return lines.join("\n");
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			event: { type: "string" },
			"head-ref": { type: "string", default: "" },
			"changed-files": { type: "string" },
		},
	});
	const changedFiles =
		values["changed-files"] === undefined
			? []
			: fs
					.readFileSync(values["changed-files"], "utf8")
					.split("\n")
					.filter((file) => file !== "");
	const outputFile = positionals[0];
	if (outputFile !== undefined) {
		const event = values.event as Event | undefined;
		if (event === undefined || !events.includes(event)) throw new Error(`--event is one of ${events.join(", ")}`);
		const outputs = outputsOf(plan({ event, headRef: values["head-ref"], changedFiles }));
		fs.appendFileSync(
			outputFile,
			Object.entries(outputs)
				.map(([name, value]) => `${name}=${value}\n`)
				.join(""),
		);
	}
	for (const event of values.event === undefined ? events : [values.event as Event]) {
		console.log(describe(event, plan({ event, headRef: values["head-ref"], changedFiles })));
	}
}
