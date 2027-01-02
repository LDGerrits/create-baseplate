import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	dev,
	type Host,
	onRojoCrash,
	onStudioClose,
	open,
	parseResult,
	type Result,
	restart,
	stop,
	studiosIn,
	sync,
	warningsIn,
} from "./studio-session.ts";

const PLACE = "/home/me/my-game/build/my-game.world.rbxl";

function session(sessionId: string, owner: string | null = null, extra: Record<string, unknown> = {}): Result {
	return {
		status: 0,
		ok: true,
		data: {
			sessionId,
			services: { studio: { owner, status: "open", place: PLACE, origin: "forge" }, rojo: { owner } },
			...extra,
		},
	};
}

const none = (): Result => ({ status: 3, ok: false, error: { code: "not_running" } });

function fakeHost(
	answers: Record<string, Result[]>,
	record?: { sessionId?: string },
	attach: number[] = [0],
	studios: string[] | null = ["id-1"],
	others: { id: string; name?: string }[] = [],
) {
	const calls: string[][] = [];
	const lines: string[] = [];
	const attached: string[][] = [];
	let saved = record;
	const host: Host = {
		forge: <Data>(args: string[]) => {
			calls.push(args);
			const queue = answers[args.join(" ")];
			const next = queue?.shift() ?? (args[0] === "status" ? none() : undefined);
			if (next === undefined) throw new Error(`unexpected forge ${args.join(" ")}`);
			return next as Result<Data>;
		},
		sleep: async () => {},
		attach: async (args) => {
			attached.push(args);
			return attach.shift() ?? 0;
		},
		findStudio: async () => (studios === null ? undefined : { ids: studios, others }),
		read: () => saved,
		write: (value) => {
			saved = value;
		},
		warnings: () => [],
		hasWorld: true,
		log: (line) => lines.push(line),
	};
	return { host, calls, lines, attached, saved: () => saved };
}

test("parseResult reads forge's last result line, and keeps the exit code", () => {
	const out = '{"type":"info","message":"x"}\n{"type":"result","command":"up","ok":true,"data":{"sessionId":"a"}}\n';
	assert.deepEqual(parseResult(out, 0), {
		type: "result",
		command: "up",
		ok: true,
		data: { sessionId: "a" },
		status: 0,
	});
	assert.equal(parseResult("boom", 1).ok, false);
});

test("open records a session it started and names the Studio to drive", async () => {
	const fake = fakeHost({ "up --studio --syncback": [session("s1", null, { started: true })] });
	assert.equal(await open(fake.host), 0);
	assert.deepEqual(fake.saved(), { sessionId: "s1" });
	const text = fake.lines.join("\n");
	assert.match(text, /session you started/);
	assert.match(text, /studio_id "id-1"/);
	assert.match(text, /mise run save/);
});

test("open --show brings Studio into view, and still names it when that fails", async () => {
	const up = () => [session("s1", null, { started: true })];
	const shown = fakeHost({ "up --studio --syncback": up(), show: [{ status: 0, ok: true }] });
	assert.equal(await open(shown.host, true), 0);
	const failed = fakeHost({
		"up --studio --syncback": up(),
		show: [{ status: 1, ok: false, error: { message: "no window" } }],
	});
	assert.equal(await open(failed.host, true), 1);
	assert.match(failed.lines.join("\n"), /into view: no window[\s\S]*studio_id "id-1"/);
});

test("open joins someone else's session without claiming it, and flags the user's own Studio", async () => {
	const joined = session("s2", "start", { started: false });
	(joined.data?.services?.studio as { origin: string }).origin = "found";
	const fake = fakeHost({ "up --studio --syncback": [joined] });
	assert.equal(await open(fake.host), 0);
	assert.equal(fake.saved(), undefined);
	assert.match(fake.lines.join("\n"), /someone else started/);
	assert.match(fake.lines.join("\n"), /it is the user's/);
});

test("open clears a killed session's leftovers with --force, once", async () => {
	const fake = fakeHost({
		"up --studio --syncback": [{ status: 6, ok: false, error: { code: "cleanup_in_progress" } }],
		"up --studio --syncback --force": [session("s3", null, { started: true })],
	});
	assert.equal(await open(fake.host), 0);
	assert.deepEqual(fake.calls.at(-1), ["up", "--studio", "--syncback", "--force"]);
});

test("open passes on what forge warns of, such as code that may not be in Studio", async () => {
	const warning = '{"event":{"message":"Auto-connect is off.","type":"warning"},"type":"event"}';
	const step = '{"event":{"name":"rojo build","status":"started","type":"step"},"type":"event"}';
	const fake = fakeHost({ "up --studio --syncback": [session("s5", null, { started: true })] });
	const { forge } = fake.host;
	let log = `not JSON\n${warning.slice(0, -10)}\n${warning.replace("Auto-connect is off.", "From an earlier session.")}\n`;
	fake.host.warnings = () => warningsIn(log);
	fake.host.forge = (args) => {
		if (args[0] === "up") log += `${step}\n${warning}\n${warning}\n`;
		return forge(args);
	};
	assert.equal(await open(fake.host), 0);
	assert.equal(fake.lines.filter((line) => line === "Auto-connect is off.").length, 1);
	assert.ok(!fake.lines.includes("From an earlier session."));
});

test("a session whose open was stopped halfway is still its own, unless a terminal holds it", async () => {
	const halfway = fakeHost({ "up --studio --syncback": [] });
	await assert.rejects(open(halfway.host), /unexpected forge up/);
	assert.deepEqual(halfway.saved(), {});

	const ended = fakeHost({ status: [session("s6")], down: [{ status: 0, ok: true }] }, {});
	assert.equal(stop(ended.host), 0);
	assert.deepEqual(ended.calls.at(-1), ["down"]);
	assert.equal(ended.saved(), undefined);

	const again = fakeHost({ status: [session("s6")], "up --studio --syncback": [session("s6")] }, {});
	assert.equal(await open(again.host), 0);
	assert.deepEqual(again.saved(), { sessionId: "s6" });

	const held = fakeHost({ status: [session("s6", "start")] }, {});
	assert.equal(stop(held.host), 0);
	assert.ok(!held.calls.some((args) => args[0] === "down"));
});

test("open without a world doesn't sync back", async () => {
	const fake = fakeHost({ "up --studio": [session("s4", null, { started: true })] });
	fake.host.hasWorld = false;
	assert.equal(await open(fake.host), 0);
	assert.doesNotMatch(fake.lines.join("\n"), /mise run save/);
});

test("open that fails ends the session it started, and no other", async () => {
	const failed = (): Result => ({
		status: 7,
		ok: false,
		error: {
			code: "plugin_protocol_mismatch",
			message: "Rojo plugin protocol 4 differs from server protocol 5.",
			hint: "Restore the plugin with the project's rojo plugin install.",
		},
	});
	const mine = fakeHost({
		"up --studio --syncback": [failed()],
		status: [none(), session("s7")],
		down: [{ status: 0, ok: true }],
	});
	assert.equal(await open(mine.host), 1);
	assert.deepEqual(mine.calls.at(-1), ["down"]);
	assert.equal(mine.saved(), undefined);
	const text = mine.lines.join("\n");
	assert.match(text, /protocol 4 differs/);
	assert.match(text, /mise run doctor/);
	assert.doesNotMatch(text, /Restore the plugin/);

	for (const status of [
		[session("s8"), session("s8")],
		[none(), session("s9", "start")],
		[none(), none()],
	]) {
		const other = fakeHost({ "up --studio --syncback": [failed()], status });
		assert.equal(await open(other.host), 1);
		assert.ok(!other.calls.some((args) => args[0] === "down"));
	}
});

test("stop ends only the session it started, and never one a terminal holds", () => {
	const mine = fakeHost({ status: [session("s1")], down: [{ status: 0, ok: true }] }, { sessionId: "s1" });
	assert.equal(stop(mine.host), 0);
	assert.deepEqual(mine.calls.at(-1), ["down"]);
	assert.equal(mine.saved(), undefined);

	const other = fakeHost({ status: [session("s9")] }, { sessionId: "s1" });
	assert.equal(stop(other.host), 0);
	assert.ok(!other.calls.some((args) => args[0] === "down"));
	assert.match(other.lines.join("\n"), /left running/);

	const held = fakeHost({ status: [session("s1", "start")] }, { sessionId: "s1" });
	assert.equal(stop(held.host), 0);
	assert.ok(!held.calls.some((args) => args[0] === "down"));
	assert.match(held.lines.join("\n"), /`mise run dev` terminal/);
});

test("stop with no session forgets the record", () => {
	const fake = fakeHost({ status: [{ status: 3, ok: false }] }, { sessionId: "old" });
	assert.equal(stop(fake.host), 0);
	assert.equal(fake.saved(), undefined);
});

test("restart leaves a Studio a terminal holds to the user, and names the new one", async () => {
	const held = fakeHost({ status: [session("s1", "start")] });
	assert.equal(await restart(held.host), 1);
	assert.ok(!held.calls.some((args) => args[0] === "restart"));
	const free = fakeHost({ status: [session("s1")], restart: [{ status: 0, ok: true }] });
	assert.equal(await restart(free.host), 0);
	assert.match(free.lines.join("\n"), /studio_id "id-1"/);
});

test("a crash Rojo writes to its log is told once, and one from an earlier session isn't", async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rojo-crash-"));
	const log = path.join(dir, "rojo.log");
	fs.writeFileSync(log, "[ERROR rojo] Rojo crashed!\n");
	let told = 0;
	const crash = new Promise<void>((resolve) => {
		const unwatch = onRojoCrash(log, () => resolve(void told++), 20);
		t.after(() => {
			unwatch();
			fs.rmSync(dir, { recursive: true, force: true });
		});
	});
	fs.appendFileSync(log, "[ERROR rojo] Rojo crashed!\n");
	await crash;
	assert.equal(told, 1);
});

test("dev refuses a second terminal, joins an agent's session, and clears leftovers", async () => {
	const second = fakeHost({ status: [session("s1", "start")] });
	assert.equal(await dev(second.host), 1);
	assert.deepEqual(second.attached, []);

	const joins = fakeHost({ status: [session("s1")] });
	assert.equal(await dev(joins.host), 0);
	assert.deepEqual(joins.attached, [["start", "--syncback"]]);

	const leftovers = fakeHost({ status: [{ status: 3, ok: false }] }, undefined, [6, 0]);
	assert.equal(await dev(leftovers.host), 0);
	assert.deepEqual(leftovers.attached, [
		["start", "--syncback"],
		["start", "--syncback", "--force"],
	]);

	const otherPlugin = fakeHost({}, undefined, [7]);
	assert.equal(await dev(otherPlugin.host), 7);
	assert.match(otherPlugin.lines.join("\n"), /mise run doctor/);
});

test("open falls back to naming the file when the MCP can't be asked, and fails when Studio never shows up", async () => {
	const unasked = fakeHost(
		{ "up --studio --syncback": [session("s5", null, { started: true })] },
		undefined,
		[0],
		null,
	);
	assert.equal(await open(unasked.host), 0);
	assert.match(unasked.lines.join("\n"), /`file` is "my-game.world.rbxl"/);
	const missing = fakeHost({ "up --studio --syncback": [session("s6", null, { started: true })] }, undefined, [0], []);
	assert.equal(await open(missing.host), 1);
	assert.match(missing.lines.join("\n"), /Enable Studio as MCP server/);
});

test("studiosIn picks the Studios that have the place open, and the others", () => {
	const answer = JSON.stringify({
		studios: [
			{ id: "a", name: "Place1" },
			{ id: "b", file: "my-game.world.rbxl" },
			{ id: "c", file: "other.world.rbxl" },
		],
	});
	assert.deepEqual(studiosIn(answer, "my-game.world.rbxl"), {
		ids: ["b"],
		others: [
			{ id: "a", name: "Place1" },
			{ id: "c", file: "other.world.rbxl" },
		],
	});
	assert.deepEqual(studiosIn("not json", "x"), { ids: [], others: [] });
});

test("sync says how to start a session when none is, and prints only what stopped it", async () => {
	const none = fakeHost({ status: [{ status: 3, ok: false }] });
	assert.equal(await sync(none.host), 1);
	assert.match(none.lines.join("\n"), /mise run studio/);

	const unsaved = fakeHost({
		status: [session("s1")],
		save: [
			{
				status: 1,
				ok: false,
				error: {
					message: "Could not assemble the captured place.",
					hint: "Run it again.",
					details: { message: "Workspace.Tower.Attributes cannot be decoded: invalid value type: 37" },
				},
			},
		],
	});
	assert.equal(await sync(unsaved.host), 1);
	assert.match(unsaved.lines.join("\n"), /Workspace\.Tower\.Attributes[\s\S]*ObjectValue[\s\S]*Ctrl\+S/);
	assert.doesNotMatch(unsaved.lines.join("\n"), /Run it again/);

	const refused = fakeHost({
		status: [session("s1")],
		save: [{ status: 0, ok: true }],
		sync: [
			{
				status: 1,
				ok: false,
				error: {
					code: "hook_failed",
					hint: "Fix the hook, or remove it from hooks in the config.",
					details: { hooks: [{ ok: true }, { ok: false, outputTail: ["names must be unique:", "  Workspace.Tower"] }] },
				},
			},
		],
	});
	assert.equal(await sync(refused.host), 1);
	assert.equal(refused.lines.join("\n"), "names must be unique:\n  Workspace.Tower");
});

test("sync waits for the session's own syncback of that save, and asks for one when it failed or never came", async () => {
	const saved: Result = { status: 0, ok: true, data: { mtime: "2026-01-01T10:00:00.000Z" } as Result["data"] };
	const syncback = (status: string, at: string, ok = true): Result => ({
		status: 0,
		ok: true,
		data: { services: { syncback: { status, lastRun: { at, durationMs: 800, ok } } } },
	});
	const before = "2026-01-01T09:59:59.000Z";
	const after = "2026-01-01T10:00:01.200Z";
	const passed = fakeHost({
		status: [session("s1"), syncback("watching", before), syncback("running", before), syncback("watching", after)],
		save: [saved],
	});
	assert.equal(await sync(passed.host), 0);
	assert.deepEqual(passed.lines, []);
	assert.deepEqual(
		passed.calls.map(([command]) => command),
		["status", "save", "status", "status", "status"],
	);

	const failed = fakeHost({
		status: [session("s1"), syncback("watching", after, false)],
		save: [saved],
		sync: [{ status: 1, ok: false, error: { message: "Rojo failed." } }],
	});
	assert.equal(await sync(failed.host), 1);
	assert.deepEqual(failed.lines, ["Rojo failed."]);

	const lost = { warnings: [{ service: "Workspace", property: "CollisionGroups" }] } as Result["data"];
	const unwatched = fakeHost({
		status: [session("s1")],
		save: [{ status: 0, ok: true, data: lost }],
		sync: [{ status: 0, ok: true }],
	});
	assert.equal(await sync(unwatched.host), 0);
	assert.deepEqual(unwatched.calls.at(-1), ["sync"]);
	assert.match(unwatched.lines.join("\n"), /can't read Workspace\.CollisionGroups[\s\S]*Ctrl\+S/);
});

test("in a game Studio keeps the world of, open names the user's places as where the map is", async () => {
	const fake = fakeHost(
		{ "up --studio": [session("s7", null, { started: true })] },
		undefined,
		[0],
		["id-1"],
		[{ id: "u1", name: "Coin Rush" }],
	);
	fake.host.hasWorld = false;
	assert.equal(await open(fake.host), 0);
	assert.match(fake.lines.join("\n"), /no map: .* Open now: Coin Rush \(studio_id "u1"\)/);
	const none = fakeHost({ "up --studio": [session("s8", null, { started: true })] });
	none.host.hasWorld = false;
	assert.equal(await open(none.host), 0);
	assert.match(none.lines.join("\n"), /ask the user to open their place in Studio/);
});

test("a Studio that closes ends the session once its last save is in world/, and not before it opened", async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-close-"));
	const place = path.join(dir, "game.rbxl");
	fs.writeFileSync(place, "");
	const now = (status: string, syncback: object = {}): Result => ({
		status: 0,
		ok: true,
		data: { sessionId: "s1", services: { studio: { owner: "start", status, place }, syncback } },
	});
	const at = new Date(Date.now() + 1000).toISOString();
	const synced = { status: "idle", lastRun: { at, durationMs: 10, ok: true } };
	const answers = [
		now("closed"),
		now("opening"),
		now("open"),
		now("closed"),
		now("closed", { status: "running" }),
		now("closed", synced),
		now("closed", synced),
	];
	let left = -1;
	const unwatch = await new Promise<() => void>((resolve) => {
		const host = {
			forge: <Data>() => (answers.shift() ?? now("gone")) as Result<Data>,
			sleep: async () => {},
		};
		const end = onStudioClose(
			host,
			() => {
				left = answers.length;
				resolve(end);
			},
			1,
		);
	});
	unwatch();
	fs.rmSync(dir, { recursive: true });
	assert.equal(left, 0);
});
