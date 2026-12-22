import assert from "node:assert/strict";
import fs from "node:fs";
import {
	type Answers,
	allMatrices,
	BATCH_SIZE,
	batchesOf,
	docsOnly,
	events,
	generators,
	MIN_NODE,
	outputsOf,
	plan,
	WINDOWS_BATCH_SIZE,
} from "../../.github/scripts/generate-matrix.ts";
import { DEFAULT_LANGUAGE, type Language } from "../src/domain/add-ons/language.ts";
import { addOns } from "../src/domain/add-ons/questions.ts";
import { test } from "./helpers.ts";

for (const [language, generator] of Object.entries(generators) as [Language, (typeof generators)[Language]][]) {
	const { flagsOf, matrices, questions } = generator;
	const flags = (games: Answers[]) => games.map(flagsOf);
	const prefix = language === DEFAULT_LANGUAGE ? "" : `--language ${language}`;
	const withPrefix = (rest: string) => [prefix, rest].filter((part) => part !== "").join(" ");

	test(`${language}: CI creates the game's every shape`, () => {
		const created = flags(matrices.create);
		assert.equal(created[0], prefix);
		const shapes = addOns.reduce((count, addOn) => count * addOn.choices.length, 1);
		assert.equal(new Set(created).size, shapes);
		for (const addOn of addOns) {
			for (const choice of addOn.choices) {
				if (choice.value !== addOn.defaultValue) {
					assert.ok(
						created.some((game) => game.includes(withPrefix(`--${addOn.name} ${choice.value}`))),
						`--${addOn.name} ${choice.value}`,
					);
				}
			}
		}
	});

	test(`${language}: runs each choice once in the real engine`, () => {
		const run = new Set(matrices.engine.flatMap((game) => Object.entries(game).map((entry) => entry.join("="))));
		for (const question of questions) {
			for (const value of question.values) assert.ok(run.has(`${question.name}=${value}`), `${question.name}=${value}`);
		}
	});
}

test("CI creates games of every language", () => {
	for (const job of ["create", "windows"] as const) {
		assert.ok(allMatrices[job].includes(""), job);
		assert.ok(allMatrices[job].includes("--language typescript"), job);
	}
});

test("every run besides the engine's creates an empty project of each language", () => {
	for (const job of ["create", "windows", "macos", "wsl"] as const) {
		assert.ok(allMatrices[job].includes("--start empty"), job);
		assert.ok(allMatrices[job].includes("--language typescript --start empty"), job);
	}
	assert.ok(!allMatrices.engine.some((flags) => flags.includes("--start")), "its specs need the starter's");
});

const games = (batches: { games: string[] }[]) => batches.flatMap((batch) => batch.games);
const weighed = (count: number) =>
	Array.from({ length: count }, (_, i) => ({ flags: `--game ${i}`, weight: 1 + (i % 3) / 10 }));

test("batches hold every game once, at most BATCH_SIZE, balanced by weight", () => {
	for (const count of [1, 5, 6, 7, 13, 18, 33]) {
		const batches = batchesOf("typescript", weighed(count));
		assert.equal(batches.length, Math.ceil(count / BATCH_SIZE), `${count} games`);
		assert.deepEqual(
			games(batches).sort(),
			weighed(count)
				.map((game) => game.flags)
				.sort(),
		);
		for (const batch of batches) assert.ok(batch.games.length <= BATCH_SIZE);
		const sizes = batches.map((batch) => batch.games.length);
		assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${sizes}`);
	}
	const heavy = batchesOf(
		"typescript",
		[
			{ flags: "a", weight: 3 },
			{ flags: "b", weight: 3 },
			{ flags: "c", weight: 1 },
			{ flags: "d", weight: 1 },
		],
		{ size: 2 },
	);
	assert.deepEqual(
		heavy.map((batch) => batch.games),
		[
			["a", "c"],
			["b", "d"],
		],
	);
});

test("batches name themselves, and the first takes the template and counts it as a game", () => {
	assert.equal(batchesOf("luau", weighed(3))[0]?.name, "luau");
	const batches = batchesOf("luau", weighed(5), { template: true });
	assert.deepEqual(
		batches.map((batch) => batch.name),
		["luau 1/2", "luau 2/2"],
	);
	assert.deepEqual(
		batches.map((batch) => batch.template),
		[true, false],
	);
	assert.deepEqual(
		batches.map((batch) => batch.games.length),
		[2, 3],
	);
	assert.equal(
		batches.every((batch) => batch.language === "luau"),
		true,
	);
});

test("a pull request creates every game in small batches of one language each, with each template checked once", () => {
	const { create, windows, engine } = plan({
		event: "pull_request",
		headRef: "feature",
		changedFiles: ["cli/src/main.ts"],
	});
	assert.deepEqual(games(create).sort(), [...allMatrices.create].sort());
	assert.deepEqual(
		create
			.filter((batch) => batch.template)
			.map((batch) => batch.language)
			.sort(),
		["luau", "typescript"],
	);
	for (const batch of create) {
		for (const game of batch.games) {
			assert.equal(game.includes("--language typescript"), batch.language === "typescript", game);
		}
	}
	assert.deepEqual(games(windows).sort(), [...allMatrices.windows].sort());
	assert.ok(windows.every((batch) => !batch.template));
	assert.ok(create.every((batch) => batch.games.length + (batch.template ? 1 : 0) <= BATCH_SIZE));
	assert.ok(windows.every((batch) => batch.games.length <= WINDOWS_BATCH_SIZE));
	assert.deepEqual(engine, []);
});

test("a push to main, the nightly run and a run by hand create the same batches and run the engine", () => {
	const pull = plan({ event: "pull_request", changedFiles: ["cli/src/main.ts"] });
	for (const event of ["push", "schedule", "workflow_dispatch"] as const) {
		const { create, windows, engine } = plan({ event, headRef: "" });
		assert.deepEqual(
			create.filter((batch) => batch.node === undefined),
			pull.create,
			event,
		);
		assert.deepEqual(windows, pull.windows, event);
		assert.deepEqual(engine, allMatrices.engine, event);
	}
});

test("only the nightly run and a run by hand add the macOS and WSL games and the minimum Node", () => {
	const minimum = (
		JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { engines: { node: string } }
	).engines.node.replace(">=", "");
	assert.match(MIN_NODE, /^\d+\.\d+\.\d+$/);
	assert.ok(MIN_NODE.startsWith(minimum), "the minimum is what the CLI's engines say");
	for (const event of ["schedule", "workflow_dispatch"] as const) {
		const { create, macos, wsl } = plan({ event, headRef: "" });
		assert.deepEqual(wsl, macos, event);
		assert.deepEqual(
			games(macos).sort(),
			["", "--language typescript", "--language typescript --start empty", "--start empty"],
			event,
		);
		assert.deepEqual(
			macos.map((batch) => batch.language).sort(),
			["luau", "typescript"],
			"a game of each language, checked as a game",
		);
		assert.ok(macos.every((batch) => !batch.template && batch.node === undefined));
		const old = create.filter((batch) => batch.node !== undefined);
		assert.deepEqual(old, [
			{
				name: `node ${MIN_NODE}`,
				language: "typescript",
				games: ["--language typescript"],
				template: false,
				node: MIN_NODE,
			},
		]);
		assert.deepEqual(games(create.filter((batch) => batch.node === undefined)).sort(), [...allMatrices.create].sort());
	}
	for (const event of ["push", "pull_request"] as const) {
		const { create, macos, wsl } = plan({ event, headRef: "feature", changedFiles: ["cli/src/main.ts"] });
		assert.deepEqual([...macos, ...wsl], [], event);
		assert.ok(
			create.every((batch) => batch.node === undefined),
			event,
		);
	}
});

test("a pull request from Renovate runs the engine when what it changes can reach a game", () => {
	for (const changed of [
		["cli/template/typescript/base/pnpm-lock.yaml"],
		["cli/template/luau/base/wally.lock", "cli/template/luau/base/wally.toml"],
		["cli/template/luau/extras/data/lapis/addon.json"],
		["cli/src/domain/kit/kit-tools.ts"],
		["cli/package.json", "pnpm-lock.yaml"],
		[".github/workflows/ci.yml", "cli/template/typescript/base/mise.toml"],
		[],
	]) {
		const { create, engine } = plan({ event: "pull_request", headRef: "renovate/biome-2.x", changedFiles: changed });
		assert.deepEqual(engine, allMatrices.engine, changed.join(", "));
		assert.deepEqual(games(create).sort(), [...allMatrices.create].sort(), changed.join(", "));
	}
});

test("a pull request from Renovate skips the engine when it changes nothing a game is made from", () => {
	for (const changed of [
		[".github/workflows/ci.yml"],
		["pnpm-lock.yaml", "package.json"],
		["mise.toml", "mise.lock"],
		["www/package.json", "pnpm-lock.yaml"],
		[".github/scripts/generate-matrix.ts", "scripts/corpus.ts"],
	]) {
		const result = plan({ event: "pull_request", headRef: "renovate/actions", changedFiles: changed });
		assert.deepEqual(result.engine, [], changed.join(", "));
		assert.equal(outputsOf(result)["run-engine"], "false");
		assert.ok(result.create.length > 0, "the games are still created");
	}
});

test("a pull request that changes only the docs, or the release's, creates no game", () => {
	const changed = [
		"www/src/content/docs/faq.md",
		"README.md",
		"cli/CHANGELOG.md",
		"www/package.json",
		".changeset/x.md",
	];
	for (const headRef of ["docs", "renovate/astro"]) {
		assert.deepEqual(plan({ event: "pull_request", headRef, changedFiles: changed }), {
			create: [],
			windows: [],
			macos: [],
			wsl: [],
			engine: [],
		});
	}
	assert.equal(plan({ event: "pull_request", changedFiles: [...changed, "cli/src/main.ts"] }).create.length > 0, true);
	assert.equal(plan({ event: "pull_request", changedFiles: [...changed, "cli/package.json"] }).create.length > 0, true);
	const release = plan({
		event: "pull_request",
		headRef: "changeset-release/main",
		changedFiles: [...changed, "cli/package.json"],
	});
	assert.deepEqual([...release.create, ...release.windows], [], "main runs them again before it publishes");
	assert.equal(plan({ event: "push", changedFiles: changed }).create.length > 0, true);
});

test("only the docs site and Markdown files outside the templates are docs", () => {
	assert.equal(docsOnly(["www/src/content/docs/faq.md", "www/astro.config.ts", "AGENTS.md", "cli/README.md"]), true);
	assert.equal(
		docsOnly(["cli/template/typescript/base/AGENTS.md"]),
		false,
		"a template's Markdown ships in every game",
	);
	assert.equal(docsOnly(["cli/template/luau/extras/managed/partial/AGENTS.md", "README.md"]), false);
	assert.equal(docsOnly(["README.md", ".github/workflows/ci.yml"]), false);
	assert.equal(docsOnly(["cli/src/docs.ts"]), false);
	assert.equal(docsOnly(["README.mdx"]), false);
	assert.equal(docsOnly([]), false, "no files means unknown");
});

test("the plan's outputs say which jobs run, so a pull request of only docs still ends in CI passed", () => {
	const none = outputsOf(plan({ event: "pull_request", changedFiles: ["README.md"] }));
	assert.deepEqual(
		[none["run-create"], none["run-windows"], none["run-macos"], none["run-wsl"], none["run-engine"]],
		["false", "false", "false", "false", "false"],
	);
	assert.deepEqual(JSON.parse(none.create ?? ""), { include: [] });
	const main = outputsOf(plan({ event: "push" }));
	assert.deepEqual(
		[main["run-create"], main["run-windows"], main["run-macos"], main["run-wsl"], main["run-engine"]],
		["true", "true", "false", "false", "true"],
	);
	const nightly = outputsOf(plan({ event: "schedule" }));
	assert.deepEqual([nightly["run-macos"], nightly["run-wsl"]], ["true", "true"]);
	const batch = (
		JSON.parse(main.create ?? "") as {
			include: { name: string; language: string; games: string[]; template: boolean }[];
		}
	).include[0];
	assert.deepEqual(Object.keys(batch ?? {}).sort(), ["games", "language", "name", "template"], "no node on a push");
	assert.deepEqual(events.length, 4);
});
