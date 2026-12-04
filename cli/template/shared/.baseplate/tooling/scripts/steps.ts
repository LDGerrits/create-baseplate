// How `mise run check` runs: check.ts lists the game's steps, and this runs them, each as soon as
// the steps it needs have passed, then reports what failed and records a pass for the hooks.
//
// Flags: --ci (no fixes, full output; `mise run ci`), --quiet (the packages install silently),
// --verbose (every step's output), --all (no step skipped for unchanged tooling), --include-off (the
// steps check.off turns off run too), --baseline (what check.off turns off isn't compared with the
// last commit), --failed <file> (the failed steps and their output, as JSON, for baseline.ts).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHECK_RECORD, partId, readRecord, stateId, writeRecord } from "../lib/fingerprint.ts";
import { filesIn, type GameModel, gameModel, gameRoot } from "../lib/game.ts";
import { ALL_RULES, readCheckOff, readRules, turnedOffSinceCommit } from "../lib/rules.ts";
import { NEVER_OFF } from "./baseline.ts";

export interface Step {
	name: string;
	command: string;
	needs: string[];
	fixCommand?: string;
	/** A formatter: once every one passed, the files are as the rest of the check sees them. */
	format?: boolean;
	/** Checks the tooling, which can be unchanged since it last passed. */
	tooling?: boolean;
	/** Checks Baseplate's own tooling (its types, tests and Luau), which only a starter game carries the sources of. */
	ownTooling?: boolean;
	/** Started with the check, so it loads while the steps it needs run; it waits for `go()`. */
	warm?: boolean;
	/** Why the game has no use for this step, which leaves it out of the check. */
	off?: string;
}

export interface Finished {
	ok: boolean;
	output: string;
	seconds: number;
}

export interface Launched {
	done: Promise<Finished>;
	go: () => void;
	cancel: () => void;
}

/**
 * Where a step ended: it ran and passed or failed, or it didn't run, because a step it needs didn't
 * pass (blocked) or it had nothing new to check (unchanged).
 */
export type Status =
	| { state: "passed" | "failed"; output: string; seconds: number }
	| { state: "blocked"; by: string }
	| { state: "unchanged"; why: string };

export interface Schedule {
	launch: (step: Step) => Launched;
	/** Why a step that could run now has nothing to check, if it hasn't. */
	unchanged?: (step: Step) => string | undefined;
	/** Called once, when every format step has passed, if there is one. */
	onFormatted?: () => void;
}

const passed = (status: Status | undefined) => status?.state === "passed" || status?.state === "unchanged";

/** Runs the steps, each as soon as the steps it needs have passed, and returns where each ended. */
export function runSteps(steps: Step[], schedule: Schedule): Promise<Map<string, Status>> {
	const warm = new Map(steps.filter((step) => step.warm === true).map((step) => [step.name, schedule.launch(step)]));
	const statuses = new Map<string, Status>();
	const running = new Set<string>();
	const formatters = steps.filter((step) => step.format === true);
	let formatted = false;
	return new Promise((finish) => {
		const settle = (step: Step, status: Status) => {
			if (status.state === "blocked" || status.state === "unchanged") warm.get(step.name)?.cancel();
			statuses.set(step.name, status);
		};
		const advance = () => {
			for (let moved = true; moved; ) {
				moved = false;
				for (const step of steps) {
					if (statuses.has(step.name) || running.has(step.name)) continue;
					const unmet = step.needs.find(
						(need) => !steps.some((one) => one.name === need) || (statuses.has(need) && !passed(statuses.get(need))),
					);
					if (unmet !== undefined) {
						settle(step, { state: "blocked", by: unmet });
						moved = true;
						continue;
					}
					if (!step.needs.every((need) => passed(statuses.get(need)))) continue;
					const why = schedule.unchanged?.(step);
					if (why !== undefined) {
						settle(step, { state: "unchanged", why });
						moved = true;
						continue;
					}
					const launched = warm.get(step.name) ?? schedule.launch(step);
					running.add(step.name);
					launched.go();
					void launched.done.then(({ ok, output, seconds }) => {
						running.delete(step.name);
						statuses.set(step.name, { state: ok ? "passed" : "failed", output, seconds });
						if (
							!formatted &&
							formatters.length > 0 &&
							formatters.every((one) => statuses.get(one.name)?.state === "passed")
						) {
							formatted = true;
							schedule.onFormatted?.();
						}
						advance();
					});
				}
			}
			if (running.size === 0) finish(statuses);
		};
		advance();
	});
}

export const ROOT = gameRoot();
const ci = process.argv.includes("--ci");
const verb = ci ? "ci" : "check";

/** Stops the check before its steps, saying why. */
export function fail(reason: string, seconds?: string): never {
	console.log(`✗ ${verb} failed${seconds === undefined ? "" : ` in ${seconds}s`}: ${reason}`);
	process.exit(1);
}

/** The workflows in .github/workflows, quoted for actionlint, or "" when there are none. */
export function workflowFiles(): string {
	const folder = path.join(ROOT, ".github", "workflows");
	const names = fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)) : [];
	return names.map((name) => `".github/workflows/${name}"`).join(" ");
}

/** Installs the packages and writes the generated files, which the model reads, and returns the model. */
export function prepare(): GameModel {
	const deps = spawnSync("mise", ["run", "--quiet", "deps"], {
		cwd: ROOT,
		encoding: "utf8",
		stdio: process.argv.includes("--quiet") ? "pipe" : "inherit",
		shell: process.platform === "win32",
	});
	if (deps.status !== 0) {
		console.error(
			`✗ deps: mise run deps failed\n${deps.error?.message ?? ""}${deps.stdout ?? ""}${deps.stderr ?? ""}`.trim(),
		);
		process.exit(1);
	}
	// The model reads the project file Rogen writes, which a fresh clone doesn't have yet: generate
	// runs before the steps are chosen.
	const generating = performance.now();
	const generated = spawnSync("mise", ["run", "--quiet", "--skip-deps", "generate"], {
		cwd: ROOT,
		encoding: "utf8",
		shell: process.platform === "win32",
	});
	if (generated.status !== 0) {
		const seconds = ((performance.now() - generating) / 1000).toFixed(1);
		const text = `${generated.error?.message ?? ""}${generated.stdout}${generated.stderr}`.trim();
		console.log(`✗ generate (${seconds}s): mise run --quiet --skip-deps generate\n${text}\n`);
		fail("generate", seconds);
	}
	const model = gameModel(ROOT);
	// A starter game ships its tools' configs, and a missing one would turn its step off: that fails the
	// check, naming the file. Another project has only the configs it chose.
	const configs: [string, boolean][] = [
		["stylua.toml", model.tools.stylua],
		["biome.json", model.tools.biome],
		["selene.toml", model.tools.selene],
		...(model.language === "typescript" ? [["eslint.config.ts", model.tools.eslint] as [string, boolean]] : []),
	];
	const missing = model.starter ? configs.flatMap(([file, there]) => (there ? [] : [file])) : [];
	if (missing.length > 0) {
		fail(
			`this game's starter files are missing: ${missing.join(", ")}. Without them the check would skip what they configure; restore them (git checkout -- <file>).`,
		);
	}
	return model;
}

/** What check.off turns off, checked against the steps and the last commit; each step it names gets its reason. */
function applyCheckOff(steps: Step[]) {
	// `--include-off` runs them anyway, to see what they report.
	const recordedOff = process.argv.includes("--include-off") ? {} : readCheckOff(ROOT);
	// compile makes the Luau the other steps check (the place, the type-check, the tests): without it they would
	// pass on a stale out/, so a project whose TypeScript doesn't compile fails the check until it does.
	const impossible = Object.keys(recordedOff).filter(
		(name) => NEVER_OFF.has(name) && steps.some((s) => s.name === name),
	);
	if (impossible.length > 0) {
		fail(
			`.baseplate/project.json's check.off turns off ${impossible.join(", ")}, which can't be turned off: the steps after it check what it compiles, and would pass on the output of an earlier compile. Fix what it reports and delete the entry.`,
		);
	}
	const unknown = Object.keys(recordedOff).filter((name) => !steps.some((step) => step.name === name));
	if (unknown.length > 0) {
		fail(
			`.baseplate/project.json's check.off names ${unknown.join(", ")}, which the check has no step for here. Its steps: ${steps.map((step) => step.name).join(", ")}. Delete the entry.`,
		);
	}
	// What the record turns off must be what the user committed: an agent can edit the file in ways the guard
	// doesn't see (a script), and this is where it is caught. `baseline.ts`, which adopt runs, writes the
	// first entries, which the first commit records.
	const sinceCommit: { added: string[]; note?: string } = process.argv.includes("--baseline")
		? { added: [] }
		: turnedOffSinceCommit(ROOT);
	if (sinceCommit.added.length > 0) {
		fail(
			`.baseplate/project.json turns off ${sinceCommit.added.join(", ")}, which the last commit doesn't. Only the user turns off steps and rules, and commits that change themselves: if you didn't mean to, restore it (\`git checkout -- .baseplate/project.json\`), fix what the step or rule reports, and tell the user.`,
		);
	}
	for (const step of steps) {
		const why = recordedOff[step.name];
		if (why !== undefined && step.off === undefined) step.off = why;
	}
	return sinceCommit.note !== undefined && Object.keys(recordedOff).length > 0 ? sinceCommit.note : undefined;
}

const toolingFile = (file: string) =>
	!file.includes("/") ||
	/^(\.baseplate\/tooling|\.agents|\.claude|\.codex|\.cursor|\.gemini|\.github\/workflows)\//.test(file);
const TOOLING_RECORD = "check-tooling-passed";
const STEP_LINES = 40;
const GENERATED_FILE = /(^|\/)(world\.d\.ts|[^/]*\.project\.json|sourcemap\.json)$/;

const words = (command: string) => [...command.matchAll(/"([^"]*)"|(\S+)/g)].map((match) => match[1] ?? match[2] ?? "");

/** The game's sources and tests, each with its hash, to tell which files the check's fixes changed. */
function sourceHashes(model: GameModel): Map<string, string> {
	const folders = [...new Set(["src", "tests", "projects", ...model.roots, ...model.tests])];
	const hashes = new Map<string, string>();
	for (const file of filesIn(ROOT, folders)) {
		if (GENERATED_FILE.test(file)) continue;
		try {
			hashes.set(
				file,
				createHash("sha256")
					.update(fs.readFileSync(path.join(ROOT, file)))
					.digest("hex"),
			);
		} catch {}
	}
	return hashes;
}

export interface CheckOptions {
	/** What to tell the user about the failed steps' output, such as the fix for a known error. */
	hints?: (output: string) => string[];
}

/** Runs the steps the game uses, reports them, records a pass and exits. */
export async function runCheck(model: GameModel, steps: Step[], options: CheckOptions = {}): Promise<never> {
	const note = applyCheckOff(steps);
	const { default: spawn } = await import("cross-spawn");
	const verbose = process.argv.includes("--verbose");
	const everything = process.argv.includes("--all") || (process.env.CI ?? "") !== "";

	const launch = (step: Step): Launched => {
		let since = performance.now();
		let go = () => {};
		let cancel = () => {};
		const done = new Promise<Finished>((resolve) => {
			const [command = "", ...args] = words(step.command);
			let output = "";
			const finish = (ok: boolean) => resolve({ ok, output, seconds: (performance.now() - since) / 1000 });
			const child = spawn(command, args, {
				cwd: ROOT,
				stdio: [step.warm === true ? "pipe" : "ignore", "pipe", "pipe"],
			});
			// A warm step that already exited (its startup failed) has no input left to write to.
			child.stdin?.on("error", () => {});
			go = () => {
				since = performance.now();
				child.stdin?.end("go\n");
			};
			cancel = () => child.stdin?.end();
			const take = (chunk: Buffer) => {
				output += chunk.toString("utf8");
			};
			child.stdout?.on("data", take);
			child.stderr?.on("data", take);
			child.on("error", (error) => {
				output += `${command}: ${error.message}\n`;
				finish(false);
			});
			child.on("close", (code) => finish(code === 0));
		});
		return { done, go, cancel };
	};

	const before = ci ? undefined : sourceHashes(model);
	// The lint step writes the ESLint rules whose fixes it applied here.
	const fixedRules = path.join(os.tmpdir(), `baseplate-fixed-${process.pid}.txt`);
	process.env.BASEPLATE_FIXED_RULES = fixedRules;
	const started = performance.now();
	const used = steps.filter((step) => step.off === undefined && (model.starter || step.ownTooling !== true));
	const notRun = steps.flatMap((step) => (step.off === undefined ? [] : [`${step.name} (${step.off})`]));
	// A step that waits for one left out waits for what that one waited for.
	const needsOf = (names: string[]): string[] =>
		names.flatMap((name) => {
			if (name === "generate") return [];
			const step = steps.find((one) => one.name === name);
			return step === undefined || step.off === undefined ? [name] : needsOf(step.needs);
		});
	const list = used.map((step) => ({
		...step,
		needs: needsOf(step.needs),
		command: (!ci && !process.argv.includes("--include-off") && step.fixCommand) || step.command,
	}));

	let formatted: { files?: string; tooling?: string } | undefined;
	let toolingUnchanged = false;
	const statuses = await runSteps(list, {
		launch,
		unchanged: (step) =>
			step.tooling === true && toolingUnchanged ? "tooling unchanged since it last passed" : undefined,
		onFormatted: () => {
			const files = stateId(ROOT, "files");
			const tree = files === undefined ? undefined : partId(ROOT, files, toolingFile);
			formatted = { files, tooling: tree };
			toolingUnchanged = !everything && tree !== undefined && readRecord(ROOT, TOOLING_RECORD) === tree;
		},
	});

	if (before !== undefined) {
		const after = sourceHashes(model);
		const fixed = [...after]
			.filter(([file, hash]) => before.has(file) && before.get(file) !== hash)
			.map(([file]) => file);
		if (fixed.length > 0) {
			const rules = fs.existsSync(fixedRules)
				? [...new Set(fs.readFileSync(fixedRules, "utf8").split("\n").filter(Boolean))]
				: [];
			console.log(`Fixed formatting or lint in: ${fixed.join(", ")}`);
			if (rules.length > 0) console.log(`ESLint rules fixed: ${rules.join(", ")}`);
		}
	}
	fs.rmSync(fixedRules, { force: true });
	// What the check saw: the files as formatting left them, unless something changed them after, such
	// as a fix the lint applied: then it runs once more, on the files as they are now.
	const after = stateId(ROOT, "files");
	const files: { state: "unknown" } | { state: "settled"; id: string } | { state: "changed" } =
		formatted?.files === undefined
			? { state: "unknown" }
			: formatted.files === after
				? { state: "settled", id: formatted.files }
				: { state: "changed" };
	if (files.state === "changed" && !ci && process.env.BASEPLATE_CHECK_AGAIN === undefined) {
		const again = spawnSync(process.execPath, process.argv.slice(1), {
			stdio: "inherit",
			env: { ...process.env, BASEPLATE_CHECK_AGAIN: "1" },
		});
		process.exit(again.status ?? 1);
	}

	const seconds = ((performance.now() - started) / 1000).toFixed(1);
	const failed: { name: string; command: string; output: string }[] = [];
	const blocked: string[] = [];
	for (const step of list) {
		const status = statuses.get(step.name);
		if (status === undefined) continue;
		if (status.state === "blocked" || status.state === "unchanged") {
			if (status.state === "blocked") blocked.push(step.name);
			if (verbose) {
				console.log(`- ${step.name}: skipped, ${status.state === "blocked" ? `${status.by} didn't pass` : status.why}`);
			}
			continue;
		}
		if (status.state === "failed") failed.push({ name: step.name, command: step.command, output: status.output });
		if (status.state === "failed" || verbose) {
			console.log(
				`${status.state === "passed" ? "✓" : "✗"} ${step.name} (${status.seconds.toFixed(1)}s): ${step.command}`,
			);
			const text = status.output.trim();
			const lines = text.split("\n");
			const shown = ci || verbose || lines.length <= STEP_LINES ? text : lines.slice(0, STEP_LINES).join("\n");
			if (text !== "") {
				console.log(
					`${shown}${shown === text ? "" : `\n… ${lines.length - STEP_LINES} more lines: run \`${step.command}\` for all of them`}\n`,
				);
			}
		}
	}
	// `--failed <file>`: the steps that failed on the project's own code, each with its output, for baseline.ts.
	const failedAt = process.argv.indexOf("--failed");
	const report = failedAt === -1 ? undefined : process.argv[failedAt + 1];
	if (report !== undefined) {
		fs.writeFileSync(report, JSON.stringify({ failed: failed.map(({ name, output }) => ({ name, output })) }));
	}
	if (failed.length > 0 || blocked.length > 0) {
		const hints = options.hints?.(failed.map((step) => step.output).join("\n")) ?? [];
		if (hints.length > 0) console.log(`${hints.join("\n")}\n`);
		fail(
			`${failed.map((step) => step.name).join(", ")}${blocked.length > 0 ? ` (not run: ${blocked.join(", ")})` : ""}`,
			seconds,
		);
	}

	if (files.state === "changed" && !ci) {
		console.log("✗ check: files changed while it ran, so it saw none of them whole; run it again.");
		process.exit(1);
	}
	if (files.state === "settled") {
		writeRecord(ROOT, CHECK_RECORD, files.id);
		if (formatted?.tooling !== undefined) writeRecord(ROOT, TOOLING_RECORD, formatted.tooling);
	}
	const { off: rulesOff, starter } = readRules();
	const skipped = list.filter((step) => statuses.get(step.name)?.state === "unchanged").map((step) => step.name);
	console.log(
		`✓ ${verb} passed in ${seconds}s (${list.length - skipped.length + 1} steps${notRun.length > 0 ? `; not run: ${notRun.join(", ")}` : ""}${skipped.length > 0 ? `; skipped, unchanged: ${skipped.join(", ")}` : ""}${rulesOff.size > 0 && (starter || rulesOff.size < ALL_RULES.length) ? `; rules off: ${[...rulesOff].join(", ")}${starter ? "" : " (not a starter game)"}` : ""}${note === undefined ? "" : `; ${note}`})`,
	);
	process.exit(0);
}
