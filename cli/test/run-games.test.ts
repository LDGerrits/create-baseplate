import assert from "node:assert/strict";
import {
	checkGame,
	type HookProbe,
	hookFailure,
	isInfrastructureFailure,
	lastJson,
	type Outcome,
	retryingMise,
	runBatch,
	runEngine,
	type Steps,
	summarise,
	withRetry,
} from "../../.github/scripts/run-games.ts";
import { test } from "./helpers.ts";

const quietly = async <T>(body: () => Promise<T>): Promise<{ result: T; log: string }> => {
	const lines: string[] = [];
	const original = console.log;
	console.log = (...args: unknown[]) => void lines.push(args.join(" "));
	try {
		return { result: await body(), log: lines.join("\n") };
	} finally {
		console.log = original;
	}
};

function fakeSteps(options: {
	create?: (flags: string) => { code: number | null; committed?: boolean; checked?: boolean; created?: boolean };
	exits?: (args: string[], dir: string) => number | null;
	hooks?: string;
	overlays?: { name: string; flags: string[] }[];
	missing?: (dir: string) => string[];
	places?: string[];
}): Steps & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		create: async (flags, _, toolingTests) => {
			calls.push(`create ${flags}${toolingTests ? " with the tooling's tests" : ""}`);
			const { code, committed, checked = committed, created } = options.create?.(flags) ?? { code: 0, committed: true };
			return { code, result: committed === undefined ? undefined : { committed, checked, created } };
		},
		mise: async (args, dir) => {
			calls.push(`mise ${args.join(" ")} in ${dir.split("/").slice(-3).join("/")}`);
			return options.exits?.(args, dir) ?? 0;
		},
		hooksPath: async () => options.hooks ?? ".githooks",
		applyCorpus: (dir, language, overlay) =>
			void calls.push(
				`corpus ${language}${overlay === undefined ? "" : ` ${overlay}`} in ${dir.split("/").slice(-3).join("/")}`,
			),
		intoOwnLayout: (dir) => void calls.push(`own layout in ${dir.split("/").slice(-3).join("/")}`),
		overlays: () => options.overlays ?? [],
		examplesMissing: (dir) => options.missing?.(dir) ?? [],
		pathsMisplaced: () => [],
		places: () => options.places ?? [],
	};
}

const batch = (games: string[], template = false) => ({
	name: "typescript 1/1",
	language: "typescript" as const,
	games,
	template,
});

test("a game committed with its hook is checked once, by the hook", async () => {
	const steps = fakeSteps({});
	const { result } = await quietly(() => checkGame("--ui vide", "/g/0/coin-rush", steps));
	assert.equal(result.failure, undefined);
	assert.deepEqual(steps.calls, ["create --ui vide"], "no second mise run ci");
});

test("a game left uncommitted is checked after it is created", async () => {
	const steps = fakeSteps({ create: () => ({ code: 0, committed: false }) });
	const { result } = await quietly(() => checkGame("--data lapis", "/g/0/coin-rush", steps));
	assert.equal(result.failure, undefined);
	assert.deepEqual(
		steps.calls.map((call) => call.replace(/ in .*/, "")),
		["create --data lapis", "mise run ci"],
	);
});

test("a game committed before its hooks were set up is checked after it is created", async () => {
	const steps = fakeSteps({ create: () => ({ code: 0, committed: true, checked: false }) });
	const { result } = await quietly(() => checkGame("", "/g/0/coin-rush", steps));
	assert.equal(result.failure, undefined);
	assert.deepEqual(
		steps.calls.map((call) => call.replace(/ in .*/, "")),
		["create ", "mise run ci"],
	);
});

test("a first commit that ran no hook is a failure, since nothing checked the game", async () => {
	const steps = fakeSteps({ hooks: "" });
	const { result } = await quietly(() => checkGame("", "/g/0/coin-rush", steps));
	assert.match(result.failure ?? "", /didn't run the game's commit hook/);
});

test("a game that can't be created, or whose check fails, says which step", async () => {
	const created = await quietly(() => checkGame("", "/d", fakeSteps({ create: () => ({ code: 1 }) })));
	assert.match(created.result.failure ?? "", /creating the game failed \(exit 1\)/);
	const commit = await quietly(() =>
		checkGame("", "/d", fakeSteps({ create: () => ({ code: 1, committed: false, created: true }) })),
	);
	assert.match(commit.result.failure ?? "", /first commit failed, so the game's check did/);
	const unrun = await quietly(() => checkGame("", "/d", fakeSteps({ create: () => ({ code: null }) })));
	assert.match(unrun.result.failure ?? "", /creating the game failed;/);
	const checked = await quietly(() =>
		checkGame("", "/d", fakeSteps({ create: () => ({ code: 0, committed: false }), exits: () => 2 })),
	);
	assert.match(checked.result.failure ?? "", /mise run ci failed \(exit 2\)/);
});

test("a failing game doesn't hide the games after it, and the batch fails", async () => {
	const steps = fakeSteps({ create: (flags) => ({ code: flags === "--data lapis" ? 1 : 0, committed: true }) });
	const { result, log } = await quietly(() => runBatch(batch(["", "--data lapis", "--ui vide"]), "/g", steps, "/t"));
	assert.equal(result, 1);
	assert.deepEqual(steps.calls, ["create  with the tooling's tests", "create --data lapis", "create --ui vide"]);
	assert.match(log, /::group::\(no add-ons\)/);
	assert.match(log, /::group::--data lapis/);
	assert.match(log, /Games in typescript 1\/1: 2 of 3 passed/);
	assert.match(log, /FAILED .* --data lapis/);
	assert.match(log, /::error title=--data lapis::creating the game failed \(exit 1\)/);
	assert.equal((log.match(/::endgroup::/g) ?? []).length, 3);
});

test("a batch of passing games passes, and the first batch checks its template first", async () => {
	const steps = fakeSteps({});
	const { result, log } = await quietly(() => runBatch(batch(["", "--ui vide"], true), "/g", steps, "/t"));
	assert.equal(result, 0);
	assert.deepEqual(steps.calls, [
		"mise trust --quiet in t/typescript/base",
		"mise install in t/typescript/base",
		"mise run install in t/typescript/base",
		"mise run ci in t/typescript/base",
		"create --language typescript --managed full",
		"corpus typescript in corpus/base/coin-rush",
		"mise run ci in corpus/base/coin-rush",
		"own layout in corpus/base/coin-rush",
		"mise run ci in corpus/base/coin-rush",
		"create ",
		"create --ui vide",
	]);
	assert.match(log, /4 of 4 passed/);
});

test("the first batch checks each add-on overlay of the corpus in a game made with its flags", async () => {
	const steps = fakeSteps({ overlays: [{ name: "vide", flags: ["--ui", "vide"] }] });
	const { result } = await quietly(() => runBatch(batch([], true), "/g", steps, "/t"));
	assert.equal(result, 0);
	assert.deepEqual(steps.calls.slice(-3), [
		"create --language typescript --managed full --ui vide",
		"corpus typescript vide in corpus/vide/coin-rush",
		"mise run ci in corpus/vide/coin-rush",
	]);
});

test("a game whose agent reads a code example found in neither its code nor the corpus fails, naming it", async () => {
	const steps = fakeSteps({ missing: () => ["AGENTS.md, example 2: onStart() {"] });
	const { result, log } = await quietly(() => runBatch(batch(["--ui vide"]), "/g", steps, "/t"));
	assert.equal(result, 1);
	assert.match(
		log,
		/--ui vide::code examples its agent reads are in neither its code nor the corpus.*AGENTS\.md, example 2: onStart\(\) \{/,
	);
});

test("a failing template fails the batch but the games still run", async () => {
	const steps = fakeSteps({ exits: (args) => (args[1] === "ci" ? 1 : 0) });
	const { result, log } = await quietly(() => runBatch(batch([""], true), "/g", steps, "/t"));
	assert.equal(result, 1);
	assert.deepEqual(steps.calls.at(-1), "create ");
	assert.match(log, /::error title=template typescript::mise run ci failed/);
});

test("a corpus the check rejects fails the batch, and says so", async () => {
	const steps = fakeSteps({ exits: (args, dir) => (args[1] === "ci" && dir.includes("corpus") ? 1 : 0) });
	const { result, log } = await quietly(() => runBatch(batch([""], true), "/g", steps, "/t"));
	assert.equal(result, 1);
	assert.match(log, /::error title=corpus typescript base::mise run ci failed on the corpus/);
	assert.match(log, /Games in typescript 1\/1: 2 of 3 passed/);
});

test("the corpus is checked again in a layout of its own, and a failure there says so", async () => {
	let moved = false;
	const steps = fakeSteps({ exits: (_, dir) => (moved && dir.includes("corpus") ? 1 : 0) });
	steps.intoOwnLayout = () => {
		moved = true;
	};
	const { result, log } = await quietly(() => runBatch(batch([], true), "/g", steps, "/t"));
	assert.equal(result, 1);
	assert.match(log, /::error title=corpus typescript base::mise run ci failed on the corpus in a layout of its own/);
});

test("the summary names each game, and marks failures", () => {
	const { markdown, text } = summarise("Games", [
		{ name: "(no add-ons)", seconds: 7.5, note: "checked in the first commit" },
		{ name: "--data lapis", seconds: 3, failure: "mise run ci failed (exit 1)\nmore" },
	]);
	assert.match(text, /^Games: 1 of 2 passed/);
	assert.match(markdown, /\| ❌ \| `--data lapis` \| 3\.0 \| mise run ci failed \(exit 1\) \|/);
	assert.match(markdown, /\| ✅ \| `\(no add-ons\)` \| 7\.5 \| checked in the first commit \|/);
});

test("reads the CLI's JSON result from the last JSON line", () => {
	assert.deepEqual(lastJson('noise\n{"ok":false}\n{"ok":true,"committed":true}\n'), { ok: true, committed: true });
	assert.equal(lastJson("no json"), undefined);
	assert.equal(lastJson("{broken"), undefined);
});

const ESC = String.fromCharCode(27);
const infra = `${ESC}[41m Roblox Infrastructure Error ${ESC}[49m\nExecution timed out: Roblox never reported a terminal state`;
const outage = " Backend Error \n  Caused by:\n    [0] ApiError: HTTP 503 UNAVAILABLE";

test("tells Roblox's own failures from a spec's", () => {
	assert.equal(isInfrastructureFailure(3, infra), true);
	assert.equal(isInfrastructureFailure(2, outage), true);
	assert.equal(isInfrastructureFailure(2, " Backend Error \n [0] NetworkError: fetch failed"), true);
	assert.equal(isInfrastructureFailure(2, " Backend Error \n [0] PollTimeoutError: gave up"), true);
	assert.equal(isInfrastructureFailure(2, " Backend Error \n [0] ApiError: HTTP 403 Forbidden"), false);
	assert.equal(isInfrastructureFailure(2, " Backend Error \n [0] ApiError: HTTP 404 Not Found"), false);
	assert.equal(isInfrastructureFailure(2, " Config Error \n bad"), false);
	assert.equal(isInfrastructureFailure(3, " Missing Gap Record \n x"), false);
	assert.equal(isInfrastructureFailure(1, `${infra}\n${outage}\n× HTTP 503 in a test`), false);
	assert.equal(isInfrastructureFailure(0, infra), false);
	assert.equal(isInfrastructureFailure(null, infra), false);
});

const outcome = (code: number | null, output = ""): Outcome => ({ code, stdout: "", output });

test("runs again once when the outcome is retryable, and not otherwise", async () => {
	const outcomes = [outcome(3, infra), outcome(0)];
	const retries: number[] = [];
	const { outcome: last, retried } = await withRetry(
		async () => outcomes.shift() ?? outcome(9),
		(o) => isInfrastructureFailure(o.code, o.output),
		{ retries: 1, delayMs: 0, onRetry: (o) => void retries.push(o.code ?? -1) },
	);
	assert.deepEqual([last.code, retried, retries], [0, 1, [3]]);

	let calls = 0;
	const failing = await withRetry(
		async () => (calls++, outcome(1, "× a spec failed")),
		(o) => isInfrastructureFailure(o.code, o.output),
		{ retries: 1, delayMs: 0, onRetry: () => assert.fail("retried a spec") },
	);
	assert.deepEqual([failing.outcome.code, calls], [1, 1]);

	calls = 0;
	const twice = await withRetry(
		async () => (calls++, outcome(3, infra)),
		(o) => isInfrastructureFailure(o.code, o.output),
		{
			retries: 1,
			delayMs: 0,
			onRetry: () => {},
		},
	);
	assert.deepEqual([twice.outcome.code, calls], [3, 2]);
});

test("the engine run retries a set that failed on Roblox's side, once, and reports it", async () => {
	const results = new Map([["/g/0/coin-rush", [outcome(2, outage), outcome(0)]]]);
	const ran: string[] = [];
	const { result, log } = await quietly(() =>
		runEngine(
			["", "--language luau"],
			"/g",
			async (dir) => {
				ran.push(dir);
				return results.get(dir)?.shift() ?? outcome(0);
			},
			0,
		),
	);
	assert.equal(result, 0);
	assert.deepEqual(ran, ["/g/0/coin-rush", "/g/0/coin-rush", "/g/1/coin-rush"]);
	assert.match(log, /::warning title=\(no add-ons\)::Roblox's side failed/);
	assert.match(log, /passed on the second try/);
});

test("the engine run doesn't retry a failing spec, and goes on to the next game", async () => {
	const ran: string[] = [];
	const { result, log } = await quietly(() =>
		runEngine(
			["", "--ui vide"],
			"/g",
			async (dir) => {
				ran.push(dir);
				return dir.includes("/0/") ? outcome(1, "× spec failed") : outcome(0);
			},
			0,
		),
	);
	assert.equal(result, 1);
	assert.deepEqual(ran, ["/g/0/coin-rush", "/g/1/coin-rush"]);
	assert.match(log, /::error title=\(no add-ons\)::the specs failed \(exit 1\)/);
});

test("when Roblox fails twice, the run stops spending its quota on the games after it", async () => {
	const ran: string[] = [];
	const { result, log } = await quietly(() =>
		runEngine(
			["", "--ui vide", "--language luau"],
			"/g",
			async (dir) => {
				ran.push(dir);
				return outcome(3, infra);
			},
			0,
		),
	);
	assert.equal(result, 1);
	assert.equal(ran.length, 2, "one game, twice");
	assert.match(log, /Roblox's side failed twice \(exit 3\)/);
	assert.match(log, /not run: Roblox's side failed on the game before/);
});

const probed: HookProbe = {
	guard: ['{"permissionDecision":"deny"}', '{"permissionDecision":"deny"}'],
	edits: ["x.ts:1 prefer-const: never reassigned", "x.ts:1 prefer-const: never reassigned"],
	stop: '{"decision":"block"}',
	listening: true,
};

test("the hooks work when each one answers through each way to start it", () => {
	assert.equal(hookFailure(probed, "typescript"), undefined);
	const luau = { ...probed, edits: ["x.luau:2 TypeError: Expected this to be 'string'"], listening: undefined };
	assert.equal(hookFailure(luau, "luau"), undefined);
});

test("the hooks fail when one says nothing, can't run or has no server for its second call", () => {
	const failure = (change: Partial<HookProbe>) => hookFailure({ ...probed, ...change }, "typescript") ?? "";
	assert.match(failure({ guard: [probed.guard[0] ?? "", ""] }), /guard didn't stop mise run publish: \(no output\)/);
	assert.match(failure({ guard: ['{"permissionDecision":"deny","reason":"The guard could not run"}'] }), /guard/);
	assert.match(failure({ edits: [probed.edits[0] ?? "", ""] }), /edit hook didn't report/);
	assert.match(failure({ listening: false }), /server wasn't listening/);
	assert.match(failure({ stop: "" }), /stop hook/);
});

test("a batch plays its first game, renders its UI and runs its doctor and hooks, and fails that game when one does", async () => {
	const probes: string[] = [];
	const steps = (options: Parameters<typeof fakeSteps>[0], result = probed) => ({
		...fakeSteps(options),
		probeHooks: async (dir: string, language: string) => {
			probes.push(`${language} ${dir.split("/").slice(-2).join("/")}`);
			return result;
		},
	});
	const works = steps({ places: ["hub", "arena"] });
	const ok = await quietly(() => runBatch(batch(["", "--managed partial"]), "/g", works, "/t"));
	assert.equal(ok.result, 0);
	assert.deepEqual(works.calls, [
		"create  with the tooling's tests",
		"mise run play hub in g/Zoë's games/coin-rush",
		"mise run ui in g/Zoë's games/coin-rush",
		"mise run doctor in g/Zoë's games/coin-rush",
		"create --managed partial",
	]);
	assert.deepEqual(probes, ["typescript Zoë's games/coin-rush"]);
	assert.match(ok.log, /played, hooks ran/);
	const silent = await quietly(() => runBatch(batch([""]), "/g", steps({}, { ...probed, stop: "" }), "/t"));
	assert.equal(silent.result, 1);
	assert.match(silent.log, /stop hook/);
	const broken = steps({ exits: (args) => (args[1] === "play" ? 1 : 0) });
	const unplayed = await quietly(() => runBatch(batch([""]), "/g", broken, "/t"));
	assert.equal(unplayed.result, 1);
	assert.match(unplayed.log, /mise run play failed \(exit 1\)/);
});

test("retryingMise runs mise again after a download fails its checksum, and stops at a real failure", async (t) => {
	t.mock.method(console, "log", () => {});
	const replies = (outputs: [number, string][]) => {
		let calls = 0;
		const next = async (): Promise<Outcome> => {
			const [code, output] = outputs[Math.min(calls++, outputs.length - 1)] ?? [0, ""];
			return { code, stdout: "", output };
		};
		return { next, calls: () => calls };
	};
	const noWait = async () => {};
	const flaky = replies([
		[1, "Checksum mismatch for file /nowhere/x.zip:"],
		[0, ""],
	]);
	assert.equal(await retryingMise(flaky.next, noWait), 0);
	assert.equal(flaky.calls(), 2);
	const broken = replies([[1, "Checksum mismatch for file /nowhere/x.zip:"]]);
	assert.equal(await retryingMise(broken.next, noWait), 1);
	assert.equal(broken.calls(), 3);
	const failing = replies([[1, "✗ ci failed: selene"]]);
	assert.equal(await retryingMise(failing.next, noWait), 1);
	assert.equal(failing.calls(), 1);
});
