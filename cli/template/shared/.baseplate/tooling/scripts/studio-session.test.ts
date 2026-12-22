import assert from "node:assert/strict";
import test from "node:test";
import { dev, type Host, open, parseResult, type Result, restart, stop, studiosIn, sync } from "./studio-session.ts";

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
	record?: { sessionId: string },
	attach: number[] = [0],
	studios: string[] | null = ["id-1"],
	others: { id: string; name?: string }[] = [],
) {
	const calls: string[][] = [];
	const lines: string[] = [];
	const attached: string[][] = [];
	let saved = record;
	const host: Host = {
		forge: (args) => {
			calls.push(args);
			const queue = answers[args.join(" ")];
			const next = queue?.shift() ?? (args[0] === "status" ? none() : undefined);
			if (next === undefined) throw new Error(`unexpected forge ${args.join(" ")}`);
			return next;
		},
		attach: (args) => {
			attached.push(args);
			return attach.shift() ?? 0;
		},
		findStudio: async () => (studios === null ? undefined : { ids: studios, others }),
		read: () => saved,
		write: (value) => {
			saved = value;
		},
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

test("open goes on with a Studio that opened but never connected, and says how its saves reach world/", async () => {
	const failed = (): Result => ({
		status: 1,
		ok: false,
		error: { code: "studio_launch_failed", message: "Roblox Studio did not open the place within 180 s." },
	});
	const opening = session("s5");
	(opening.data?.services?.studio as { status: string }).status = "opening";
	const fake = fakeHost({ "up --studio --syncback": [failed()], status: [none(), opening] });
	assert.equal(await open(fake.host), 0);
	assert.deepEqual(fake.saved(), { sessionId: "s5" });
	const text = fake.lines.join("\n");
	assert.match(text, /studio_id "id-1"/);
	assert.match(text, /without the game's code/);
	assert.match(text, /save_place/);

	const closed = session("s6");
	(closed.data?.services?.studio as { status: string }).status = "closed";
	const never = fakeHost({
		"up --studio --syncback": [failed()],
		status: [none(), closed, closed],
		down: [{ status: 0, ok: true }],
	});
	assert.equal(await open(never.host), 1);
	assert.deepEqual(never.calls.at(-1), ["down"]);
	assert.match(never.lines.join("\n"), /Couldn't open Studio: Roblox Studio did not open/);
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

test("dev refuses a second terminal, joins an agent's session, and clears leftovers", () => {
	const second = fakeHost({ status: [session("s1", "start")] });
	assert.equal(dev(second.host), 1);
	assert.deepEqual(second.attached, []);

	const joins = fakeHost({ status: [session("s1")] });
	assert.equal(dev(joins.host), 0);
	assert.deepEqual(joins.attached, [["start", "--syncback"]]);

	const leftovers = fakeHost({ status: [{ status: 3, ok: false }] }, undefined, [6, 0]);
	assert.equal(dev(leftovers.host), 0);
	assert.deepEqual(leftovers.attached, [
		["start", "--syncback"],
		["start", "--syncback", "--force"],
	]);

	const otherPlugin = fakeHost({}, undefined, [7]);
	assert.equal(dev(otherPlugin.host), 7);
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

test("sync says how to start a session when none is, and prints only what stopped it", () => {
	const none = fakeHost({ status: [{ status: 3, ok: false }] });
	assert.equal(sync(none.host), 1);
	assert.match(none.lines.join("\n"), /mise run studio/);

	const fine = fakeHost({ status: [session("s1")], save: [{ status: 0, ok: true }], sync: [{ status: 0, ok: true }] });
	assert.equal(sync(fine.host), 0);
	assert.deepEqual(fine.lines, []);

	const unsaved = fakeHost({
		status: [session("s1")],
		save: [{ status: 1, ok: false, error: { message: "The operation was aborted." } }],
	});
	assert.equal(sync(unsaved.host), 1);
	assert.match(unsaved.lines.join("\n"), /operation was aborted[\s\S]*Ctrl\+S/);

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
	assert.equal(sync(refused.host), 1);
	assert.equal(refused.lines.join("\n"), "names must be unique:\n  Workspace.Tower");
});

test("sync takes what Studio itself last saved when Studio never connected, since forge can't make it save", () => {
	const opening = () => {
		const status = session("s1");
		(status.data?.services?.studio as { status: string }).status = "opening";
		return status;
	};
	const fine = fakeHost({ status: [opening()], syncback: [{ status: 0, ok: true }] });
	assert.equal(sync(fine.host), 0);
	assert.deepEqual(fine.calls, [["status"], ["syncback"]]);
	assert.match(fine.lines.join("\n"), /what Studio itself last saved[\s\S]*save_place/);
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
