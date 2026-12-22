// How `mise run check` runs: check.ts lists the game's steps, and this runs them, each as soon as
// the steps it needs have passed, then reports what failed and records a pass for the hooks.
//
// Flags: --ci (no fixes, full output; `mise run ci`), --quiet (the packages install silently),
// --verbose (every step's output), --all (nothing skipped for having passed before), --include-off
// (the steps check.off turns off run too, and the problems check.known records fail), --baseline
// (what the record turns off isn't compared with the last commit), --failed <file> (the failed steps,
// their output and their problems counted by file, as JSON, for baseline.ts).
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { forgetUnchecked } from "../hooks/unchecked.ts";
import { CHECK_RECORD, partId, readRecord, recordFile, stateId, writeRecord } from "../lib/fingerprint.ts";
import { filesIn, type GameModel, gameModel, gameRoot, tsOption } from "../lib/game.ts";
import { type Known, readCheckKnown, readCheckOff, turnedOffSinceCommit } from "../lib/rules.ts";
import { spawnSync, spawn as start } from "../lib/spawn.ts";
import { inTurn, takeMachineTurn, takeTurn } from "../lib/turns.ts";
import { UNFINISHED } from "../lib/unfinished.ts";
import { NEVER_OFF } from "./baseline.ts";
import { countByFile, judge, type Reader } from "./known.ts";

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
	/** Checks the tooling through its tests or Luau, which a game made for use leaves out. */
	ownTests?: boolean;
	/**
	 * Starts once these passed, before all it `needs` did, so it can load or work ahead meanwhile; it reports
	 * after `go()`, or never when a step it needs fails.
	 */
	warm?: string[];
	/** Why the game has no use for this step, which leaves it out of the check. */
	off?: string;
	/** For a step whose problems are each in a file, so that those a project already had can be let through. */
	perFile?: {
		read: Reader;
		/** The command whose output `read` reads, where the step's usual ones print something else. */
		command?: string;
		/** The command that formats `files`: those with nothing recorded, so the recorded ones aren't rewritten. */
		format?: (files: string[]) => string;
	};
}

export interface Finished {
	ok: boolean;
	/** The command's exit code; a tool that found problems exits with 1. */
	code?: number;
	output: string;
	seconds: number;
}

export interface Launched {
	done: Promise<Finished>;
	go: () => void;
	cancel: () => void;
}

/**
 * Where a step ended: it ran and passed or failed, or reached a time limit, which says nothing about the code
 * (unfinished), or it didn't run, because a step it needs didn't pass (blocked) or it had nothing new to check
 * (unchanged).
 */
export type Status =
	| { state: "passed" | "failed" | "unfinished"; output: string; seconds: number }
	| { state: "blocked"; by: string }
	| { state: "unchanged"; why: string };

export interface Schedule {
	launch: (step: Step) => Launched;
	/** Why a step that could run now has nothing to check, if it hasn't. */
	unchanged?: (step: Step) => string | undefined;
	/** Called once, when every format step has passed, if there is one. */
	onFormatted?: () => void;
}

const stateOf = ({ ok, code }: Finished) => (ok ? "passed" : code === UNFINISHED ? "unfinished" : "failed");

const passed = (status: Status | undefined) => status?.state === "passed" || status?.state === "unchanged";

export function runSteps(steps: Step[], schedule: Schedule): Promise<Map<string, Status>> {
	const warm = new Map<string, Launched>();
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
					if (!warm.has(step.name) && step.warm?.every((need) => passed(statuses.get(need))))
						warm.set(step.name, schedule.launch(step));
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
					void launched.done.then((finished) => {
						const { output, seconds } = finished;
						running.delete(step.name);
						statuses.set(step.name, { state: stateOf(finished), output, seconds });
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

/** Runs steps as `launch` does, passing one where no file has more problems than `known` records. */
export function letKnownThrough(launch: (step: Step) => Launched, known: Known, fix: boolean) {
	const allowed = new Map<string, number>();
	const files = new Map<string, Record<string, number>>();
	const again = (step: Step) => {
		const launched = launch({ ...step, warm: undefined });
		launched.go();
		return launched.done;
	};
	const through = (step: Step): Launched => {
		const launched = launch(step);
		const { perFile } = step;
		if (perFile === undefined) return launched;
		const recorded = known[step.name];
		const read = (result: Finished) => (result.code === 1 ? perFile.read(result.output) : undefined);
		const done = launched.done.then(async (first) => {
			let result = first;
			let found = read(result);
			if (fix && recorded !== undefined && perFile.format !== undefined && found !== undefined) {
				const fresh = Object.keys(countByFile(found.problems)).filter((file) => !(file in recorded));
				if (fresh.length > 0) {
					await again({ ...step, command: perFile.format(fresh) });
					result = await again(step);
					found = read(result);
				}
			}
			if (found === undefined) return result;
			files.set(step.name, countByFile(found.problems));
			if (recorded === undefined) return result;
			const verdict = judge(found, recorded);
			if (!verdict.ok) return { ...result, output: verdict.report };
			allowed.set(step.name, verdict.allowed);
			return { ...result, ok: true };
		});
		return { ...launched, done };
	};
	return { launch: through, allowed, files };
}

/** `steps` without the waits on formatters and linters, which only report: for `--include-off`. */
export function unblocked(steps: Step[]): Step[] {
	const reports = new Set(steps.filter((step) => step.format || step.perFile).map((step) => step.name));
	return steps.map((step) => ({ ...step, needs: step.needs.filter((need) => !reports.has(need)) }));
}

export const ROOT = gameRoot();
const ci = process.argv.includes("--ci");
const verb = ci ? "ci" : "check";

function fail(reason: string, seconds?: string): never {
	console.log(`✗ ${verb} failed${seconds === undefined ? "" : ` in ${seconds}s`}: ${reason}`);
	process.exit(1);
}

/** The workflows in .github/workflows, quoted for actionlint, or "" when there are none. */
export function workflowFiles(): string {
	const folder = path.join(ROOT, ".github", "workflows");
	const names = fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => /\.ya?ml$/.test(name)) : [];
	return names.map((name) => `".github/workflows/${name}"`).join(" ");
}

/** Waits for another check in this folder, which builds and renders into the same files, and keeps the next one waiting. */
export async function takeFolderTurn(): Promise<boolean> {
	const folder = recordFile(ROOT, "check-turns");
	if (folder === undefined || inTurn()) return false;
	return takeTurn(folder, 1, ([other]) =>
		console.log(`Another check is running in this folder (process ${other}): waiting for it to end.`),
	);
}

export async function prepare(): Promise<GameModel> {
	await takeFolderTurn();
	// One mise run: `generate` depends on `deps`, which makes the installed packages match their locks first.
	const generating = performance.now();
	const generated = spawnSync("mise", ["run", "--quiet", "generate"], {
		cwd: ROOT,
		encoding: "utf8",
	});
	if (generated.status !== 0) {
		const seconds = ((performance.now() - generating) / 1000).toFixed(1);
		const text = `${generated.error?.message ?? ""}${generated.stdout}${generated.stderr}`.trim();
		console.log(`✗ generate (${seconds}s): mise run --quiet generate\n${text}\n`);
		fail("generate", seconds);
	}
	const model = gameModel(ROOT);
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

function applyCheckOff(steps: Step[], known: Known) {
	const recordedOff = process.argv.includes("--include-off") ? {} : readCheckOff(ROOT);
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
	const uncounted = Object.keys(known).filter(
		(name) => !steps.some((step) => step.name === name && step.perFile !== undefined),
	);
	if (uncounted.length > 0) {
		fail(
			`.baseplate/project.json's check.known records problems for ${uncounted.join(", ")}, which the check can't count by file here. The steps it can: ${steps.flatMap((step) => (step.perFile === undefined ? [] : [step.name])).join(", ")}. Delete the entry.`,
		);
	}
	const sinceCommit: { added: string[]; note?: string } = process.argv.includes("--baseline")
		? { added: [] }
		: turnedOffSinceCommit(ROOT);
	if (sinceCommit.added.length > 0) {
		fail(
			`.baseplate/project.json lets through more than the last commit does: ${sinceCommit.added.join(", ")}. Only the user turns off steps and rules or records problems, and commits that change themselves: if you didn't mean to, restore it (\`git checkout -- .baseplate/project.json\`), fix what the check reports, and tell the user.`,
		);
	}
	for (const step of steps) {
		const why = recordedOff[step.name];
		if (why !== undefined && step.off === undefined) step.off = why;
	}
	const recorded = Object.keys(recordedOff).length + Object.keys(known).length;
	return sinceCommit.note !== undefined && recorded > 0 ? sinceCommit.note : undefined;
}

// What the tooling's steps read: the tooling itself, the agent tools' files, the workflows, the game's
// own root files they type-check or take their settings from, and the project file, whose check.off and
// check.known say which steps run and what they let through.
export const toolingFile = (file: string) =>
	file === ".baseplate/project.json" ||
	/^(\.baseplate\/tooling|\.agents|\.claude|\.codex|\.cursor|\.gemini|\.github\/workflows)\//.test(file) ||
	/^(projects\/[^/]+\/)?[^/]*\.config\.ts$/.test(file) ||
	/^(mise\.toml|mise\.lock|tsconfig[^/]*\.json|\.luaurc|\.vscode\/settings\.json)$/.test(file);

/** Whether the tooling ships its own tests: not in a game made for use, which has no way to change it. */
export function hasToolingTests(root: string): boolean {
	const scripts = path.join(root, ".baseplate", "tooling", "scripts");
	return fs.existsSync(scripts) && fs.readdirSync(scripts).some((name) => name.endsWith(".test.ts"));
}

export const runsHere = (
	step: Pick<Step, "ownTooling" | "ownTests">,
	model: Pick<GameModel, "starter">,
	tests: boolean,
) => (step.ownTooling !== true || model.starter) && (step.ownTests !== true || tests);
const TOOLING_RECORD = "check-tooling-passed";
const INPUTS_RECORD = "check-inputs-passed";
const STEP_LINES = 40;
const GENERATED_FILE = /(^|\/)(world\.d\.ts|[^/]*\.project\.json|sourcemap\.json)$/;
/** A warm step waits for its cue on stdin, which someone who runs its command doesn't give it. */
const toRun = (command: string) => command.replace(/ --wait\b/, "");

const words = (command: string) => [...command.matchAll(/"([^"]*)"|(\S+)/g)].map((match) => match[1] ?? match[2] ?? "");

function sourceHashes(model: GameModel): Map<string, string> {
	const folders = [...new Set(["src", "tests", "projects", "world", ...model.roots, ...model.tests])];
	return hashesOf(filesIn(ROOT, folders).filter((file) => !GENERATED_FILE.test(file)));
}

function hashesOf(files: string[]): Map<string, string> {
	const hashes = new Map<string, string>();
	for (const file of files) {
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

/** The packages there are, by name: `generate` holds their versions to the locks. */
function installedPackages(): string[] {
	const list = (folder: string): string[] => {
		try {
			return fs.readdirSync(path.join(ROOT, folder)).filter((name) => !name.startsWith("."));
		} catch {
			return [];
		}
	};
	return ["node_modules", "Packages", "ServerPackages", "DevPackages"].flatMap((folder) =>
		list(folder).flatMap((name) => [name, ...(/^(@|_Index$)/.test(name) ? list(path.join(folder, name)) : [])]),
	);
}

/** Every file a pass depends on that git may ignore: the sources, the world, the project files and the editor's settings. */
const inputHashes = (model: GameModel, sources: Map<string, string>) =>
	new Map([
		...sources,
		...hashesOf([...model.places.flatMap(({ codeProject }) => codeProject ?? []), ".vscode/settings.json"]),
	]);

/**
 * What a pass depends on: git's tree, the files git may ignore, the packages, and the tools, by the
 * folders mise puts on the PATH, which it names after their versions.
 */
export function inputsId(
	tree: string,
	hashes: Map<string, string>,
	packages = installedPackages(),
	onPath = process.env.PATH ?? "",
): string {
	const tools = onPath.split(path.delimiter).filter((folder) => /[\\/]installs[\\/]/.test(folder));
	const hash = createHash("sha256");
	for (const part of [tree, ...new Set(tools.sort()), ...packages, ...[...hashes].flat()]) hash.update(`${part}\0`);
	return hash.digest("hex");
}

/**
 * The names of the files the compiler wrote, which a pass depends on too: one that is gone fails the built game,
 * and nothing in the sources says so.
 */
export function outputsId(model: Pick<GameModel, "root" | "language" | "places">): string {
	const hash = createHash("sha256");
	for (const { name, dir } of model.language === "typescript" ? model.places : []) {
		const tsconfig = dir === "." ? "tsconfig.json" : `tsconfig.${name}.json`;
		try {
			const outDir = path.join(model.root, tsOption(model.root, tsconfig, "outDir", "out"));
			for (const file of fs.readdirSync(outDir, { recursive: true, encoding: "utf8" }).sort()) {
				if (file.endsWith(".luau")) hash.update(`${name}/${file}\0`);
			}
		} catch {}
	}
	return hash.digest("hex");
}

/** Runs this check anew, in the turn it has, and ends as that does. */
async function runAgain(env: Record<string, string> = {}): Promise<never> {
	const again = start(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, ...env } });
	for (const signal of ["SIGTERM", "SIGHUP"] as const) process.on(signal, () => again.kill(signal));
	const code = await new Promise<number | null>((resolve) => {
		again.on("error", () => resolve(1));
		again.on("close", resolve);
	});
	process.exit(code ?? 1);
}

export interface CheckOptions {
	/** What to tell the user about the failed steps' output, such as the fix for a known error. */
	hints?: (output: string) => string[];
	/** A failed step's output without what another failed step's problems cause. */
	own?: (step: string, output: string, failed: string[]) => string;
}

export async function runCheck(model: GameModel, steps: Step[], options: CheckOptions = {}): Promise<never> {
	const includeOff = process.argv.includes("--include-off");
	const baseline = process.argv.includes("--baseline");
	const known = includeOff ? {} : readCheckKnown(ROOT);
	const note = applyCheckOff(steps, known);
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
			const finish = (code: number | null) =>
				resolve({ ok: code === 0, code: code ?? undefined, output, seconds: (performance.now() - since) / 1000 });
			const child = spawn(command, args, {
				cwd: ROOT,
				stdio: [step.warm === undefined ? "ignore" : "pipe", "pipe", "pipe"],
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
				finish(null);
			});
			child.on("close", finish);
		});
		return { done, go, cancel };
	};

	const before = ci ? undefined : sourceHashes(model);
	if (before !== undefined && process.argv.length === 2 && !everything) {
		const tree = stateId(ROOT, "files");
		if (
			tree !== undefined &&
			tree === readRecord(ROOT, CHECK_RECORD) &&
			`${inputsId(tree, inputHashes(model, before))} ${outputsId(model)}` === readRecord(ROOT, INPUTS_RECORD)
		) {
			console.log("✓ check passed already on exactly these files (`mise run check --all` runs it again)");
			process.exit(0);
		}
	}
	// The files, and so the steps, may have changed while it waited.
	if (await takeMachineTurn()) await runAgain();
	const fixedRules = path.join(os.tmpdir(), `baseplate-fixed-${process.pid}.txt`);
	process.env.BASEPLATE_FIXED_RULES = fixedRules;
	const started = performance.now();
	const toolingTests = hasToolingTests(ROOT);
	const used = steps.filter((step) => step.off === undefined && runsHere(step, model, toolingTests));
	const notRun = steps.flatMap((step) => (step.off === undefined ? [] : [`${step.name} (${step.off})`]));
	const needsThatRun = (names: string[]): string[] =>
		names.flatMap((name) => {
			if (name === "generate") return [];
			const step = steps.find((one) => one.name === name);
			return step === undefined || step.off === undefined ? [name] : needsThatRun(step.needs);
		});
	const list = used.map((step) => ({
		...step,
		needs: needsThatRun(step.needs),
		warm: step.warm && needsThatRun(step.warm),
		command:
			(step.name in known || baseline ? step.perFile?.command : undefined) ??
			((!ci && !includeOff && step.fixCommand) || step.command),
	}));
	const through = letKnownThrough(launch, known, !ci && !baseline && !includeOff);

	let formatted: { files?: string; tooling?: string; inputs?: string } | undefined;
	let toolingUnchanged = false;
	const statuses = await runSteps(includeOff ? unblocked(list) : list, {
		launch: through.launch,
		unchanged: (step) =>
			step.tooling === true && toolingUnchanged ? "tooling unchanged since it last passed" : undefined,
		onFormatted: () => {
			const files = stateId(ROOT, "files");
			const tree = files === undefined ? undefined : partId(ROOT, files, toolingFile);
			formatted = { files, tooling: tree, inputs: files && inputsId(files, inputHashes(model, sourceHashes(model))) };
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
	const after = stateId(ROOT, "files");
	const files: { state: "unknown" } | { state: "settled"; id: string } | { state: "changed" } =
		formatted?.files === undefined
			? { state: "unknown" }
			: formatted.files === after
				? { state: "settled", id: formatted.files }
				: { state: "changed" };
	if (files.state === "changed" && !ci && process.env.BASEPLATE_CHECK_AGAIN === undefined) {
		await runAgain({ BASEPLATE_CHECK_AGAIN: "1" });
	}

	const seconds = ((performance.now() - started) / 1000).toFixed(1);
	const failed: { name: string; command: string; output: string }[] = [];
	const unfinished: { name: string; output: string }[] = [];
	const blocked: string[] = [];
	const failing = [...statuses].filter(([, status]) => status.state === "failed").map(([name]) => name);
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
		if (status.state === "failed")
			failed.push({ name: step.name, command: toRun(step.command), output: status.output });
		if (status.state === "unfinished") unfinished.push({ name: step.name, output: status.output });
		if (status.state !== "passed" || verbose) {
			const mark = { passed: "✓", failed: "✗", unfinished: "… not finished:" }[status.state];
			console.log(`${mark} ${step.name} (${status.seconds.toFixed(1)}s): ${toRun(step.command)}`);
			const own = status.state === "failed" && !verbose ? options.own : undefined;
			const text = (own?.(step.name, status.output, failing) ?? status.output).trim();
			const lines = text.split("\n");
			const shown = ci || verbose || lines.length <= STEP_LINES ? text : lines.slice(0, STEP_LINES).join("\n");
			if (text !== "") {
				console.log(
					`${shown}${shown === text ? "" : `\n… ${lines.length - STEP_LINES} more lines: run \`${toRun(step.command)}\` for all of them`}\n`,
				);
			}
		}
	}
	const failedAt = process.argv.indexOf("--failed");
	const report = failedAt === -1 ? undefined : process.argv[failedAt + 1];
	if (report !== undefined) {
		const counted = failed.map(({ name, output }) => ({ name, output, files: through.files.get(name) }));
		fs.writeFileSync(report, JSON.stringify({ failed: counted, unfinished }));
	}
	const names = (list: { name: string }[]) => list.map(({ name }) => name).join(", ");
	const notRunEither = blocked.length > 0 ? ` (not run: ${blocked.join(", ")})` : "";
	if (failed.length > 0) {
		const hints = options.hints?.(failed.map((step) => step.output).join("\n")) ?? [];
		if (hints.length > 0) console.log(`${hints.join("\n")}\n`);
		const late = unfinished.length > 0 ? `; ${names(unfinished)} didn't finish, which is no failure` : "";
		fail(`${names(failed)}${late}${notRunEither}`, seconds);
	}
	if (unfinished.length > 0) {
		console.log(
			`✗ ${verb} didn't finish in ${seconds}s: ${names(unfinished)} ran out of time${notRunEither}. Nothing failed, so change nothing for it, but it hasn't passed either: run it again.`,
		);
		process.exit(UNFINISHED);
	}
	if (blocked.length > 0) fail(notRunEither.trim(), seconds);

	if (files.state === "changed" && !ci) {
		console.log("✗ check: files changed while it ran, so it saw none of them whole; run it again.");
		process.exit(1);
	}
	if (files.state === "settled") {
		writeRecord(ROOT, CHECK_RECORD, files.id);
		forgetUnchecked(ROOT);
		if (formatted?.tooling !== undefined) writeRecord(ROOT, TOOLING_RECORD, formatted.tooling);
		if (formatted?.inputs !== undefined) writeRecord(ROOT, INPUTS_RECORD, `${formatted.inputs} ${outputsId(model)}`);
	}
	const skipped = list.filter((step) => statuses.get(step.name)?.state === "unchanged").map((step) => step.name);
	const allowed = [...through.allowed];
	const knownNote =
		allowed.length === 0
			? ""
			: `; known problems let through: ${allowed.reduce((sum, [, count]) => sum + count, 0)} (${allowed.map(([name, count]) => `${name} ${count}`).join(", ")})`;
	console.log(
		`✓ ${verb} passed in ${seconds}s (${list.length - skipped.length + 1} steps${notRun.length > 0 ? `; not run: ${notRun.join(", ")}` : ""}${knownNote}${skipped.length > 0 ? `; skipped, unchanged: ${skipped.join(", ")}` : ""}${note === undefined ? "" : `; ${note}`})`,
	);
	process.exit(0);
}
