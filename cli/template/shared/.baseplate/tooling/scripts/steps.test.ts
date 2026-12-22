import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { UNFINISHED } from "../lib/unfinished.ts";
import { seleneProblems } from "./known.ts";
import {
	hasToolingTests,
	inputsId,
	type Launched,
	letKnownThrough,
	outputsId,
	runSteps,
	runsHere,
	type Status,
	type Step,
	toolingFile,
	unblocked,
} from "./steps.ts";

function fakeLaunch(failing: string[] = []) {
	const log: string[] = [];
	const launch = (step: Step): Launched => {
		log.push(`launch ${step.name}`);
		let go!: () => void;
		const started = new Promise<void>((resolve) => {
			go = resolve;
		});
		return {
			done: started.then(() => {
				log.push(`run ${step.name}`);
				return { ok: !failing.includes(step.name), output: `${step.name} said`, seconds: 0 };
			}),
			go,
			cancel: () => log.push(`cancel ${step.name}`),
		};
	};
	return { log, launch };
}

const states = (statuses: Map<string, Status>) =>
	Object.fromEntries([...statuses].map(([name, status]) => [name, status.state]));

test("runs each step once the steps it needs passed", async () => {
	const { log, launch } = fakeLaunch();
	const statuses = await runSteps(
		[
			{ name: "format", command: "", needs: [], format: true },
			{ name: "compile", command: "", needs: ["format"] },
			{ name: "test", command: "", needs: ["compile"] },
		],
		{ launch },
	);
	assert.deepEqual(states(statuses), { format: "passed", compile: "passed", test: "passed" });
	assert.deepEqual(log, ["launch format", "run format", "launch compile", "run compile", "launch test", "run test"]);
	assert.deepEqual(statuses.get("test"), { state: "passed", output: "test said", seconds: 0 });
});

test("a step that fails blocks what needs it, all the way down, and a warm step it blocks is cancelled", async () => {
	const { log, launch } = fakeLaunch(["format"]);
	const statuses = await runSteps(
		[
			{ name: "test", command: "", needs: ["compile"] },
			{ name: "format", command: "", needs: [] },
			{ name: "compile", command: "", needs: ["format"] },
			{ name: "lint", command: "", needs: ["format"], warm: [] },
		],
		{ launch },
	);
	assert.deepEqual(states(statuses), { test: "blocked", format: "failed", compile: "blocked", lint: "blocked" });
	assert.deepEqual(statuses.get("test"), { state: "blocked", by: "compile" });
	assert.ok(log.includes("cancel lint"));
	assert.ok(!log.some((line) => /run (compile|test|lint)/.test(line)));
});

test("a step that ran out of time is neither passed nor failed, and blocks what needs it", async () => {
	const { launch } = fakeLaunch();
	const late = (step: Step): Launched => ({
		...launch(step),
		done: Promise.resolve({ ok: false, code: UNFINISHED, output: "", seconds: 0 }),
	});
	const statuses = await runSteps(
		[
			{ name: "boot", command: "", needs: [] },
			{ name: "test", command: "", needs: ["boot"] },
		],
		{ launch: late },
	);
	assert.deepEqual(states(statuses), { boot: "unfinished", test: "blocked" });
});

test("what a TypeScript game compiled to is part of what a pass depends on", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "outputs-"));
	const model = { root, language: "typescript" as const, places: [{ name: "game", dir: ".", codeProject: undefined }] };
	fs.mkdirSync(path.join(root, "out", "shared"), { recursive: true });
	const module = path.join(root, "out", "shared", "slices.luau");
	fs.writeFileSync(module, "");
	const whole = outputsId(model);
	fs.writeFileSync(module, "changed");
	assert.equal(outputsId(model), whole, "only its name counts");
	fs.rmSync(module);
	assert.notEqual(outputsId(model), whole);
	fs.rmSync(path.join(root, "out"), { recursive: true });
	assert.notEqual(outputsId(model), whole);
	fs.rmSync(root, { recursive: true });
});

test("a warm step starts after the steps it names, and reports after those it needs", async () => {
	const { log, launch } = fakeLaunch();
	const statuses = await runSteps(
		[
			{ name: "editor", command: "", needs: ["compile"], warm: ["format"] },
			{ name: "format", command: "", needs: [] },
			{ name: "compile", command: "", needs: ["format"] },
		],
		{ launch },
	);
	assert.deepEqual(states(statuses), { format: "passed", compile: "passed", editor: "passed" });
	assert.deepEqual(log, [
		"launch format",
		"run format",
		"launch editor",
		"launch compile",
		"run compile",
		"run editor",
	]);
});

test("a pass stands for the files git ignores, the packages and the tools' versions too", () => {
	const of = (change: { tree?: string; source?: string; packages?: string[]; node?: string }) =>
		inputsId(
			change.tree ?? "tree",
			new Map([["src/secret.ts", change.source ?? "a"]]),
			change.packages ?? ["@rbxts", "react"],
			["/usr/bin", `/me/mise/installs/node/${change.node ?? "24.1.0"}/bin`].join(path.delimiter),
		);
	assert.equal(of({}), of({}));
	for (const change of [{ tree: "other" }, { source: "b" }, { packages: ["@rbxts"] }, { node: "24.2.0" }])
		assert.notEqual(of(change), of({}), JSON.stringify(change));
});

test("a step with nothing new to check is unchanged, decided once formatting passed", async () => {
	const { log, launch } = fakeLaunch();
	let formatted = false;
	const statuses = await runSteps(
		[
			{ name: "format", command: "", needs: [], format: true },
			{ name: "tooling-tests", command: "", needs: ["format"], tooling: true },
		],
		{
			launch,
			onFormatted: () => {
				formatted = true;
			},
			unchanged: (step) => (step.tooling === true && formatted ? "tooling unchanged" : undefined),
		},
	);
	assert.deepEqual(statuses.get("tooling-tests"), { state: "unchanged", why: "tooling unchanged" });
	assert.ok(!log.includes("launch tooling-tests"));
});

test("a need that names no step blocks the step, rather than leaving it waiting", async () => {
	const { launch } = fakeLaunch();
	const statuses = await runSteps([{ name: "test", command: "", needs: ["compiel"] }], { launch });
	assert.deepEqual(statuses.get("test"), { state: "blocked", by: "compiel" });
});

test("the formatters run side by side, and the rest is told once both passed", async () => {
	const { log, launch } = fakeLaunch();
	let told = 0;
	const statuses = await runSteps(
		[
			{ name: "stylua", command: "", needs: [], format: true },
			{ name: "format", command: "", needs: [], format: true },
			{ name: "lint", command: "", needs: ["stylua", "format"] },
		],
		{ launch, onFormatted: () => told++ },
	);
	assert.deepEqual(states(statuses), { stylua: "passed", format: "passed", lint: "passed" });
	assert.deepEqual(log.slice(0, 2), ["launch stylua", "launch format"]);
	assert.equal(told, 1);
});

test("without a format step, nothing is told the files are formatted", async () => {
	const { launch } = fakeLaunch();
	let told = 0;
	await runSteps([{ name: "lint", command: "", needs: [] }], { launch, onFormatted: () => told++ });
	assert.equal(told, 0);
});

test("to show everything, a step waits only for those that make what it reads, not those that report problems", () => {
	const steps: Step[] = [
		{ name: "stylua", command: "", needs: [], format: true },
		{ name: "compile", command: "", needs: ["stylua"] },
		{ name: "luau-lsp", command: "", needs: ["compile"], perFile: { read: seleneProblems } },
		{ name: "editor", command: "", needs: ["luau-lsp", "compile"] },
	];
	assert.deepEqual(
		unblocked(steps).map((step) => step.needs),
		[[], [], ["compile"], ["compile"]],
	);
});

const warnings = (...files: string[]) =>
	[
		...files.map((file) => `${file}:1:1: warning[unused_variable]: x`),
		"Results:",
		"0 errors",
		`${files.length} warnings`,
		"0 parse errors",
	].join("\n");

function toolPrinting(outputs: Record<string, { code: number; output: string }[]>) {
	const ran: string[] = [];
	const launch = (step: Step): Launched => {
		ran.push(step.command);
		const { code, output } = outputs[step.command]?.shift() ?? { code: 0, output: "" };
		return {
			done: Promise.resolve({ ok: code === 0, code, output, seconds: 1 }),
			go: () => {},
			cancel: () => {},
		};
	};
	return { ran, launch };
}

const selene: Step = {
	name: "selene",
	command: "check",
	needs: [],
	perFile: { read: seleneProblems, format: (files) => `format ${files.join(" ")}` },
};

async function judged(tool: ReturnType<typeof toolPrinting>, known: Record<string, number> | undefined, fix = false) {
	const through = letKnownThrough(tool.launch, known === undefined ? {} : { selene: known }, fix);
	const result = await through.launch(selene).done;
	return { ...result, allowed: through.allowed.get("selene"), files: through.files.get("selene") };
}

test("a step with recorded problems passes while no file has more, and says how many it let through", async () => {
	const result = await judged(toolPrinting({ check: [{ code: 1, output: warnings("a", "a") }] }), { a: 2 });
	assert.deepEqual([result.ok, result.allowed], [true, 2]);
	const more = await judged(toolPrinting({ check: [{ code: 1, output: warnings("a", "new") }] }), { a: 2 });
	assert.equal(more.ok, false);
	assert.match(more.output, /^new: 1 problem, and none recorded$/m);
});

test("without a record the step is as the tool left it, with its problems counted for the baseline", async () => {
	const result = await judged(toolPrinting({ check: [{ code: 1, output: warnings("a", "a", "b") }] }), undefined);
	assert.deepEqual([result.ok, result.files], [false, { a: 2, b: 1 }]);
	assert.equal(result.output, warnings("a", "a", "b"));
});

test("a tool that crashed fails, whatever is recorded", async () => {
	for (const crash of [
		{ code: 2, output: warnings("a") },
		{ code: 1, output: "thread 'main' panicked" },
		{ code: 1, output: "" },
	]) {
		const result = await judged(toolPrinting({ check: [crash] }), { a: 5 });
		assert.deepEqual([result.ok, result.output, result.files], [false, crash.output, undefined]);
	}
});

test("fixing formats only the files with nothing recorded, then checks again", async () => {
	const tool = toolPrinting({
		check: [
			{ code: 1, output: warnings("old", "new") },
			{ code: 1, output: warnings("old") },
		],
	});
	const result = await judged(tool, { old: 1 }, true);
	assert.deepEqual(tool.ran, ["check", "format new", "check"]);
	assert.equal(result.ok, true);
	const ci = toolPrinting({ check: [{ code: 1, output: warnings("new") }] });
	assert.equal((await judged(ci, { old: 1 })).ok, false);
	assert.deepEqual(ci.ran, ["check"]);
});

test("only the files the tooling's steps read count as the tooling", () => {
	for (const file of [
		"mise.toml",
		"mise.lock",
		"rbx-forge.config.ts",
		"jest.config.ts",
		"tsconfig.json",
		".luaurc",
		".vscode/settings.json",
		"projects/lobby/rbx-forge.config.ts",
		".baseplate/tooling/lib/game.ts",
		".claude/settings.json",
		".github/workflows/ci.yml",
		// check.off and check.known: a step it stops turning off has to run again.
		".baseplate/project.json",
	]) {
		assert.equal(toolingFile(file), true, file);
	}
	for (const file of [
		"README.md",
		"AGENTS.md",
		"biome.json",
		"wally.toml",
		"src/server/start.server.luau",
		".gitignore",
		".baseplate/agent-files.json",
	]) {
		assert.equal(toolingFile(file), false, file);
	}
});

test("the steps for Baseplate's own tooling run where it has the sources they check", () => {
	const types: Pick<Step, "ownTooling" | "ownTests"> = { ownTooling: true };
	const tests: Pick<Step, "ownTooling" | "ownTests"> = { ownTooling: true, ownTests: true };
	const other: Pick<Step, "ownTooling" | "ownTests"> = {};
	assert.deepEqual(
		[types, tests, other].map((step) => runsHere(step, { starter: true }, false)),
		[true, false, true],
	);
	assert.deepEqual(
		[types, tests, other].map((step) => runsHere(step, { starter: true }, true)),
		[true, true, true],
	);
	assert.deepEqual(
		[types, tests, other].map((step) => runsHere(step, { starter: false }, true)),
		[false, false, true],
	);
});

test("the tooling has tests where a *.test.ts file sits beside its scripts", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "tooling-tests-"));
	try {
		const scripts = path.join(root, ".baseplate", "tooling", "scripts");
		assert.equal(hasToolingTests(root), false);
		fs.mkdirSync(scripts, { recursive: true });
		fs.writeFileSync(path.join(scripts, "check.ts"), "");
		assert.equal(hasToolingTests(root), false);
		fs.writeFileSync(path.join(scripts, "steps.test.ts"), "");
		assert.equal(hasToolingTests(root), true);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
