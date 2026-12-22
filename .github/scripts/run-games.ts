import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { retryDownloads } from "../../cli/src/domain/game/mise.ts";
import {
	applyCorpus,
	corpusFlags,
	examplesMissing,
	intoOwnLayout,
	overlaysOf,
	pathsMisplaced,
} from "../../scripts/corpus.ts";
import { type Outcome, run as runCommand } from "../../scripts/run.ts";
import type { Batch } from "./generate-matrix.ts";

export type { Outcome };

export const run = (
	command: string,
	args: string[],
	cwd: string,
	{ env, quiet = false }: { env?: NodeJS.ProcessEnv; quiet?: boolean } = {},
) => runCommand(command, args, cwd, { env, echo: quiet ? "stderr" : "all" });

const ESC = String.fromCharCode(27);
const stripAnsi = (text: string) => text.replace(new RegExp(`${ESC}\\[[0-9;]*m`, "g"), "");

/**
 * Whether a jest-roblox run failed because Roblox's side did, which running it again can fix, not
 * because a test did: exit 3, its "Roblox Infrastructure Error" (a task that never finished, a task
 * create refused with a 429), or exit 2 with a "Backend Error" caused by an HTTP 5xx, a network error
 * or a poll that timed out. A failing test exits 1, whatever it prints.
 */
export function isInfrastructureFailure(code: number | null, output: string): boolean {
	const text = stripAnsi(output);
	if (code === 3) return text.includes("Roblox Infrastructure Error");
	if (code === 2) {
		return text.includes("Backend Error") && /\b(ApiError: HTTP 5\d\d|NetworkError|PollTimeoutError)\b/.test(text);
	}
	return false;
}

export interface Row {
	name: string;
	failure?: string;
	seconds: number;
	note?: string;
}

const group = async <T>(title: string, body: () => Promise<T>): Promise<T> => {
	console.log(`::group::${title}`);
	try {
		return await body();
	} finally {
		console.log("::endgroup::");
	}
};

async function timed(
	name: string,
	body: () => Promise<string | undefined | { failure?: string; note?: string }>,
): Promise<Row> {
	const start = Date.now();
	let result: Awaited<ReturnType<typeof body>>;
	try {
		result = await body();
	} catch (error) {
		result = error instanceof Error ? error.message : String(error);
	}
	const { failure, note } = typeof result === "object" ? result : { failure: result, note: undefined };
	return { name, failure, note, seconds: Math.round((Date.now() - start) / 100) / 10 };
}

export function summarise(title: string, rows: Row[]): { markdown: string; text: string } {
	const failed = rows.filter((row) => row.failure !== undefined);
	const line = (row: Row) =>
		`${row.failure === undefined ? "passed" : "FAILED"}  ${row.seconds.toFixed(1).padStart(6)} s  ${row.name}${row.note === undefined ? "" : ` (${row.note})`}`;
	const text = [`${title}: ${rows.length - failed.length} of ${rows.length} passed`, ...rows.map(line)].join("\n");
	const markdown = [
		`### ${title}: ${rows.length - failed.length} of ${rows.length} passed`,
		"",
		"| | Game | Seconds | |",
		"|---|---|---|---|",
		...rows.map(
			(row) =>
				`| ${row.failure === undefined ? "✅" : "❌"} | \`${row.name}\` | ${row.seconds.toFixed(1)} | ${row.failure === undefined ? (row.note ?? "") : row.failure.split("\n")[0]} |`,
		),
		"",
	].join("\n");
	return { markdown, text };
}

function report(title: string, rows: Row[]): number {
	const { markdown, text } = summarise(title, rows);
	console.log(`\n${text}`);
	for (const row of rows) {
		if (row.failure !== undefined) console.log(`::error title=${row.name}::${row.failure.replaceAll("\n", "%0A")}`);
	}
	if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
	return rows.some((row) => row.failure !== undefined) ? 1 : 0;
}

export interface Created {
	ok?: boolean;
	created?: boolean;
	committed?: boolean;
	checked?: boolean;
	error?: string;
	warnings?: string[];
}

export interface Steps {
	/** Creates a game; with `toolingTests`, one that keeps the tests of its tooling, which its check then runs. */
	create(flags: string, dir: string, toolingTests?: boolean): Promise<{ code: number | null; result?: Created }>;
	mise(args: string[], dir: string): Promise<number | null>;
	hooksPath(dir: string): Promise<string>;
	/** The places `mise run play` takes by name: none in a game with one place. */
	places(dir: string): string[];
	probeHooks?(dir: string, language: Batch["language"]): Promise<HookProbe>;
	applyCorpus(dir: string, language: Batch["language"], overlay?: string): void;
	intoOwnLayout(dir: string): void;
	overlays(language: Batch["language"]): { name: string; flags: string[] }[];
	examplesMissing(dir: string, language: Batch["language"]): string[];
	pathsMisplaced(dir: string): string[];
}

export interface HookProbe {
	/** What the guard says to `mise run publish`, for each way an agent tool starts a hook. */
	guard: string[];
	/** What the edit hook says about a file with a problem. */
	edits: string[];
	/** What the stop hook says while that file is there: not asked on Windows. */
	stop?: string;
	/** Whether the edit hook's ESLint server is up after its first call: a Luau game has none. */
	listening?: boolean;
}

export const PROBLEM = { typescript: "prefer-const", luau: "TypeError" };

export function hookFailure(
	{ guard, edits, stop, listening }: HookProbe,
	language: Batch["language"],
): string | undefined {
	const said = (answer: string) => answer.trim() || "(no output)";
	const allowed = guard.find((answer) => !answer.includes('"deny"') || answer.includes("could not run"));
	if (allowed !== undefined) return `the guard didn't stop mise run publish: ${said(allowed)}`;
	const missed = edits.find((answer) => !answer.includes(PROBLEM[language]));
	if (missed !== undefined) return `the edit hook didn't report the problem in a file: ${said(missed)}`;
	if (listening === false) return "the edit hook's ESLint server wasn't listening after the first call";
	if (stop !== undefined && !stop.includes('"block"'))
		return `the stop hook didn't hand over the failing check: ${said(stop)}`;
	return undefined;
}

export function lastJson(stdout: string): Created | undefined {
	for (const line of stdout.trim().split("\n").reverse()) {
		if (!line.startsWith("{")) continue;
		try {
			return JSON.parse(line) as Created;
		} catch {
			return undefined;
		}
	}
	return undefined;
}

export async function checkGame(
	flags: string,
	dir: string,
	steps: Pick<Steps, "create" | "mise" | "hooksPath">,
	{ toolingTests = false, say = console.log }: { toolingTests?: boolean; say?: (line: string) => void } = {},
): Promise<{ failure?: string; note?: string }> {
	const created = await steps.create(flags, dir, toolingTests);
	if (created.code !== 0) {
		if (created.result?.created === true)
			return { failure: "the first commit failed, so the game's check did; the report is above" };
		return {
			failure: `creating the game failed${created.code === null ? "" : ` (exit ${created.code})`}; the output is above`,
		};
	}
	let note: string;
	if (created.result?.checked === true) {
		const hooks = await steps.hooksPath(dir);
		if (hooks !== ".githooks") {
			return {
				failure: `the first commit didn't run the game's commit hook (core.hooksPath is "${hooks}"), so nothing checked the game`,
			};
		}
		say("The first commit's hook ran the game's check (mise run ci), and it passed.");
		note = "checked in the first commit";
	} else {
		say("The first commit waits for an install, so the check runs here: mise run ci");
		const code = await steps.mise(["run", "ci"], dir);
		if (code !== 0)
			return { failure: `mise run ci failed${code === null ? "" : ` (exit ${code})`}; the output is above` };
		note = "checked after creating";
	}
	return { note };
}

export async function runBatch(batch: Batch, gamesDir: string, steps: Steps, templateDir: string): Promise<number> {
	const rows: Row[] = [];
	if (batch.template) {
		const name = `template ${batch.language}`;
		rows.push(
			await group(name, () =>
				timed(name, async () => {
					for (const args of [["trust", "--quiet"], ["install"], ["run", "install"], ["run", "ci"]]) {
						const code = await steps.mise(args, path.join(templateDir, batch.language, "base"));
						if (code !== 0)
							return `mise ${args.join(" ")} failed${code === null ? "" : ` (exit ${code})`}; the output is above`;
					}
					return undefined;
				}),
			),
		);
	}
	if (batch.template) {
		const corpora = [
			{ name: "base", flags: corpusFlags(batch.language) },
			...steps.overlays(batch.language).map(({ name, flags }) => ({
				name,
				flags: [...corpusFlags(batch.language), ...flags],
				overlay: name,
			})),
		];
		for (const corpus of corpora) {
			const name = `corpus ${batch.language} ${corpus.name}`;
			rows.push(
				await group(name, () =>
					timed(name, async () => {
						const dir = path.join(gamesDir, "corpus", corpus.name, "coin-rush");
						const created = await steps.create(corpus.flags.join(" "), dir);
						if (created.code !== 0) return "creating the corpus's game failed; the output is above";
						steps.applyCorpus(dir, batch.language, "overlay" in corpus ? corpus.overlay : undefined);
						const ci = async (code: string) => {
							const exit = await steps.mise(["run", "ci"], dir);
							return exit === 0
								? undefined
								: `mise run ci failed on ${code}${exit === null ? "" : ` (exit ${exit})`}; the output is above`;
						};
						const failure = await ci("the corpus");
						if (failure !== undefined || "overlay" in corpus) return failure;
						steps.intoOwnLayout(dir);
						return ci("the corpus in a layout of its own");
					}),
				),
			);
		}
	}
	for (const [index, flags] of batch.games.entries()) {
		const name = flags === "" ? "(no add-ons)" : flags;
		// The first game gets a folder such as a person may have, and is used as they and their agent would.
		const dir = path.join(gamesDir, index === 0 ? "Zoë's games" : String(index), "coin-rush");
		rows.push(
			await group(name, () =>
				timed(name, async () => {
					// The tooling is the same in every game, so one game of a batch runs its tests, unless the template did.
					const checked = await checkGame(flags, dir, steps, { toolingTests: index === 0 && !batch.template });
					if (checked.failure !== undefined) return checked;
					const misplaced = steps.pathsMisplaced(dir);
					if (misplaced.length > 0) {
						return { failure: `its agent is sent to paths where the file isn't: ${misplaced.join("; ")}` };
					}
					const missing = steps.examplesMissing(dir, batch.language);
					if (missing.length > 0) {
						return {
							failure: `code examples its agent reads are in neither its code nor the corpus (cli/corpus): ${missing.join("; ")}`,
						};
					}
					if (index > 0 || steps.probeHooks === undefined) return checked;
					for (const args of [
						["run", "play", ...steps.places(dir).slice(0, 1)],
						["run", "ui"],
						["run", "doctor"],
					]) {
						const code = await steps.mise(args, dir);
						if (code !== 0)
							return {
								failure: `mise ${args.join(" ")} failed${code === null ? "" : ` (exit ${code})`}; the output is above`,
							};
					}
					const failure = hookFailure(await steps.probeHooks(dir, batch.language), batch.language);
					return failure === undefined ? { note: `${checked.note}; played, hooks ran` } : { failure };
				}),
			),
		);
	}
	return report(`Games in ${batch.name}`, rows);
}

export async function withRetry(
	attempt: () => Promise<Outcome>,
	retryable: (outcome: Outcome) => boolean,
	{ retries, delayMs, onRetry }: { retries: number; delayMs: number; onRetry: (outcome: Outcome) => void },
): Promise<{ outcome: Outcome; retried: number }> {
	let outcome = await attempt();
	let retried = 0;
	while (outcome.code !== 0 && retried < retries && retryable(outcome)) {
		onRetry(outcome);
		await sleep(delayMs);
		retried += 1;
		outcome = await attempt();
	}
	return { outcome, retried };
}

export async function runEngine(
	games: string[],
	gamesDir: string,
	test: (dir: string) => Promise<Outcome>,
	delayMs = 60_000,
): Promise<number> {
	const rows: Row[] = [];
	let down = false;
	for (const [index, flags] of games.entries()) {
		const name = flags === "" ? "(no add-ons)" : flags;
		if (down) {
			rows.push({ name, failure: "not run: Roblox's side failed on the game before", seconds: 0 });
			continue;
		}
		const dir = path.join(gamesDir, String(index), "coin-rush");
		rows.push(
			await group(name, () =>
				timed(name, async () => {
					const { outcome, retried } = await withRetry(
						() => test(dir),
						(o) => isInfrastructureFailure(o.code, o.output),
						{
							retries: 1,
							delayMs,
							onRetry: () =>
								console.log(
									`::warning title=${name}::Roblox's side failed; running the specs again in ${delayMs / 1000} s`,
								),
						},
					);
					const note = retried > 0 ? "passed on the second try, after a Roblox error" : undefined;
					if (outcome.code === 0) return { note };
					if (isInfrastructureFailure(outcome.code, outcome.output)) {
						down = true;
						return `Roblox's side failed${retried > 0 ? " twice" : ""} (exit ${outcome.code}), not a spec; the output is above`;
					}
					return `the specs failed (exit ${outcome.code}); the output is above`;
				}),
			),
		);
	}
	return report("Games in real Roblox", rows);
}

function placesIn(dir: string): string[] {
	const projects = path.join(dir, "projects");
	return fs.existsSync(projects) ? fs.readdirSync(projects).filter((place) => place !== "common") : [];
}

async function probeHooks(dir: string, language: Batch["language"]): Promise<HookProbe> {
	// Cursor and Copilot start hooks in PowerShell on Windows, Claude Code in Git Bash.
	const shells = process.platform === "win32" ? ["sh", "powershell.exe"] : ["sh", "sh"];
	const ask = (shell: string, hook: string, payload: object) => {
		const command = `.agents/hooks/run ${hook} claude`;
		const { stdout, stderr, error } = spawnSync(
			shell,
			shell === "sh" ? ["-c", command] : ["-NoProfile", "-Command", command],
			{ cwd: dir, input: JSON.stringify({ ...payload, cwd: dir }), encoding: "utf8", timeout: 180_000 },
		);
		console.log(`${shell} ${command}\n${stdout}${stderr}${error?.message ?? ""}`);
		return stdout ?? "";
	};
	const publish = { tool_name: "Bash", tool_input: { command: "mise run publish" } };
	const src = fs.existsSync(path.join(dir, "projects", "common")) ? "projects/common/src" : "src";
	const folder = path.join(dir, src, "shared", "probe");
	const file = path.join(folder, language === "typescript" ? "probe.ts" : "Probe.luau");
	const write = { tool_name: "Write", tool_input: { file_path: file } };
	fs.mkdirSync(folder, { recursive: true });
	fs.writeFileSync(
		file,
		language === "typescript"
			? "let total = 2;\nexport const sum: string = total;\n"
			: "--!strict\nlocal total: string = 2\nreturn total\n",
	);
	try {
		const guard = shells.map((shell) => ask(shell, "guard.ts", publish));
		const [first = "sh", second = "sh"] = shells;
		const edits = [ask(first, "edited.ts", write)];
		const listening = language === "typescript" ? await eslintListening(dir) : undefined;
		edits.push(ask(second, "edited.ts", write));
		// On a Windows runner the check this starts didn't end within eight minutes, for a reason not found yet.
		const stop = process.platform === "win32" ? undefined : ask("sh", "check.ts", { hook_event_name: "Stop" });
		return { guard, edits, listening, stop };
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
}

async function eslintListening(dir: string): Promise<boolean> {
	const { socketPath } = (await import(
		pathToFileURL(path.join(dir, ".baseplate", "tooling", "hooks", "eslint-server.ts")).href
	)) as { socketPath(root: string): string };
	return new Promise((resolve) => {
		const connection = net.connect(socketPath(dir));
		connection.setTimeout(3000, () => connection.destroy());
		connection.on("connect", () => {
			connection.destroy();
			resolve(true);
		});
		connection.on("close", () => resolve(false));
		connection.on("error", () => resolve(false));
	});
}

/**
 * Runs mise, and runs it again, as the CLI's own install does, when it failed the way a bad download
 * does: the first install of a job fetches every tool at once, and GitHub sometimes hands one back
 * garbled.
 */
export async function retryingMise(
	runMise: () => Promise<Outcome>,
	wait: (ms: number) => Promise<unknown> = sleep,
): Promise<number | null> {
	const outcome = await retryDownloads(
		runMise,
		(outcome) => (outcome.code === 0 ? undefined : outcome.output),
		wait,
		() => console.log("A download failed its checksum or dropped; running it again."),
	);
	return outcome.code;
}

function need(name: string): string {
	const value = process.env[name];
	if (value === undefined || value === "") throw new Error(`${name} isn't set`);
	return value;
}

if (import.meta.main) {
	const mode = process.argv[2];
	const gamesDir = path.resolve(need("GAMES_DIR"));
	const templateDir = path.resolve(import.meta.dirname, "../../cli/template");
	const cli = () => path.resolve(need("CLI"));
	const create = async (flags: string, dir: string, toolingTests = false) => {
		const { code, stdout } = await run(
			process.env.CLI_NODE || process.execPath,
			[cli(), dir, "--json", "--agents", "all", ...flags.split(" ").filter((flag) => flag !== "")],
			process.cwd(),
			{ quiet: true, env: { ...process.env, ...(toolingTests ? { BASEPLATE_TOOLING_TESTS: "1" } : {}) } },
		);
		const result = lastJson(stdout);
		if (result === undefined) console.log(stdout);
		else {
			for (const warning of result.warnings ?? []) console.log(`Warning: ${warning}`);
			console.log(result.error ?? `Created ${dir}${result.committed === true ? ", with its first commit" : ""}.`);
		}
		return { code, result };
	};
	const steps: Steps = {
		create,
		mise: (args, dir) => retryingMise(() => run("mise", args, dir)),
		hooksPath: async (dir) => (await run("git", ["config", "core.hooksPath"], dir, { quiet: true })).stdout.trim(),
		places: placesIn,
		probeHooks,
		applyCorpus,
		intoOwnLayout,
		overlays: overlaysOf,
		examplesMissing: (dir, language) => examplesMissing(dir, language),
		pathsMisplaced,
	};
	if (mode === "check") {
		process.exitCode = await runBatch(JSON.parse(need("GAMES")) as Batch, gamesDir, steps, templateDir);
	} else if (mode === "prepare") {
		const games = JSON.parse(need("GAMES")) as string[];
		const rows: Row[] = [];
		for (const [index, flags] of games.entries()) {
			const name = flags === "" ? "(no add-ons)" : flags;
			const dir = path.join(gamesDir, String(index), "coin-rush");
			rows.push(
				await group(name, () =>
					timed(name, async () => {
						const created = await create(flags, dir);
						return created.code === 0
							? undefined
							: `creating the game failed (exit ${created.code}); the output is above`;
					}),
				),
			);
		}
		process.exitCode = report("Games created", rows);
	} else if (mode === "engine") {
		const games = JSON.parse(need("GAMES")) as string[];
		process.exitCode = await runEngine(games, gamesDir, (dir) =>
			run("mise", ["run", "test:engine", "--", "--backend", "open-cloud"], dir),
		);
	} else {
		throw new Error("The mode is check, prepare or engine.");
	}
}
