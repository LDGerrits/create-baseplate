import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { mergeText } from "../src/domain/agent-files/agent-files.ts";
import { planChoiceChange, type Tree } from "../src/domain/game/change-add-ons.ts";
import { CLI, create, GIT_IDENTITY, recordOf, tempDir, test } from "./helpers.ts";

const tree = (files: Record<string, string>): Tree =>
	new Map(Object.entries(files).map(([file, text]) => [file, Buffer.from(text)]));
const plan = (base: Record<string, string>, ours: Record<string, string>, theirs: Record<string, string>) =>
	planChoiceChange(tree(base), tree(theirs), (file) => tree(ours).get(file), mergeText);
const text = (written: Map<string, Buffer>) =>
	Object.fromEntries([...written].map(([file, bytes]) => [file, bytes.toString("utf8")]));

test("a file the new choice adds is written, and one of the game's own of that name kept apart", () => {
	assert.deepEqual(text(plan({}, {}, { a: "new\n" }).write), { a: "new\n" });
	const clash = plan({}, { a: "mine\n" }, { a: "new\n" });
	assert.deepEqual(text(clash.write), { "a.baseplate-new": "new\n" });
	assert.deepEqual(clash.clashes, ["a"]);
});

test("a file the change leaves as it was isn't touched, whatever the game did to it", () => {
	const result = plan({ a: "same\n" }, { a: "mine\n" }, { a: "same\n" });
	assert.deepEqual(text(result.write), {});
	assert.deepEqual(result.remove, []);
});

test("a file the game left alone takes the new choice's version; one it changed merges", () => {
	assert.deepEqual(text(plan({ a: "old\n" }, { a: "old\n" }, { a: "new\n" }).write), { a: "new\n" });
	const merged = plan(
		{ a: "one\ntwo\nthree\nfour\nfive\n" },
		{ a: "one\ntwo\nthree\nfour\nfive\nmine\n" },
		{ a: "ONE\ntwo\nthree\nfour\nfive\n" },
	);
	assert.deepEqual(text(merged.write), { a: "ONE\ntwo\nthree\nfour\nfive\nmine\n" });
	assert.deepEqual(merged.merged, ["a"]);
	const clash = plan({ a: "old\n" }, { a: "mine\n" }, { a: "new\n" });
	assert.deepEqual(text(clash.write), { "a.baseplate-new": "new\n" });
	assert.deepEqual(clash.clashes, ["a"]);
});

test("a file the old choice had goes, unless the game changed it", () => {
	assert.deepEqual(plan({ a: "old\n" }, { a: "old\n" }, {}).remove, ["a"]);
	const kept = plan({ a: "old\n" }, { a: "mine\n" }, {});
	assert.deepEqual(kept.remove, []);
	assert.deepEqual(kept.kept, ["a"]);
});

test("a file the game deleted stays deleted", () => {
	const result = plan({ a: "old\n" }, {}, { a: "new\n" });
	assert.deepEqual(text(result.write), {});
	assert.deepEqual(result.skipped, ["a"]);
});

test("a binary file the game changed isn't merged as text", () => {
	const base = new Map([["m.rbxm", Buffer.from([0, 1, 2])]]);
	const theirs = new Map([["m.rbxm", Buffer.from([0, 1, 3])]]);
	const ours = Buffer.from([0, 1, 4]);
	const result = planChoiceChange(base, theirs, () => ours, mergeText);
	assert.deepEqual(result.clashes, ["m.rbxm"]);
	assert.deepEqual([...result.write.keys()], ["m.rbxm.baseplate-new"]);
});

const add = (cwd: string, ...args: string[]) =>
	spawnSync("node", [CLI, "add", ...args, "--json", "--no-install"], {
		cwd,
		encoding: "utf8",
		env: { ...process.env, ...GIT_IDENTITY },
	});
const result = (run: ReturnType<typeof add>) => JSON.parse(run.stdout) as Record<string, any>;
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const exists = (dir: string, file: string) => fs.existsSync(path.join(dir, file));

test("adds player data to a game made without it, keeping the game's own code, and records the choice", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game", "--data", "none").status, 0);
	const main = path.join(dir, "src", "client", "Ui.client.luau");
	const mine = `${read(dir, "src/client/Ui.client.luau")}print("mine")\n`;
	fs.writeFileSync(main, mine);
	const run = add(dir, "--data", "profilestore");
	assert.equal(run.status, 0, run.stdout + run.stderr);
	const out = result(run);
	assert.equal(out.ok, true);
	assert.deepEqual(out.addOns.data, "profilestore");
	assert.equal(recordOf(dir).addOns.data, "profilestore");
	assert.ok(exists(dir, "src/server/playerdata/PlayerData.server.luau"));
	assert.match(read(dir, "wally.toml"), /ProfileStore/);
	assert.match(read(dir, "AGENTS.md"), /PlayerData\.server\.luau/);
	assert.equal(read(dir, "src/client/Ui.client.luau"), mine);
	assert.deepEqual(out.clashes, []);
	const agentFiles = JSON.parse(read(dir, ".baseplate/agent-files.json")) as { files: Record<string, string> };
	assert.equal(agentFiles.files["AGENTS.md"], read(dir, "AGENTS.md"), "sync merges against what add wrote");
});

test("swaps one library for another, and takes it back out with none", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game", "--data", "profilestore").status, 0);
	const swapped = add(dir, "--data", "lapis");
	assert.equal(swapped.status, 0, swapped.stdout + swapped.stderr);
	assert.match(read(dir, "wally.toml"), /Lapis/);
	assert.doesNotMatch(read(dir, "wally.toml"), /ProfileStore/);
	assert.match(
		result(swapped).warnings[0],
		/saved data doesn't move/,
		"players' data stays in the old library's format",
	);
	const removed = add(dir, "--data", "none");
	assert.equal(removed.status, 0, removed.stdout + removed.stderr);
	assert.deepEqual(result(removed).warnings, []);
	assert.ok(!exists(dir, "src/server/playerdata/PlayerData.server.luau"));
	assert.equal(recordOf(dir).addOns.data, "none");
});

test("keeps an edited file the old choice had, and says so", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game", "--data", "profilestore").status, 0);
	const service = path.join(dir, "src/server/playerdata/PlayerData.server.luau");
	fs.appendFileSync(service, "-- mine\n");
	const run = add(dir, "--data", "none");
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(fs.existsSync(service));
	assert.ok((result(run).kept as string[]).includes("src/server/playerdata/PlayerData.server.luau"));
});

test("a TypeScript game takes a library's packages into its package.json", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game", "--language", "typescript", "--state", "none").status, 0);
	const run = add(dir, "--state", "charm");
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(read(dir, "package.json"), /@rbxts\/charm/);
});

test("refuses a shape question, a choice the language lacks, and choices that can't go together", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game", "--language", "typescript", "--ui", "vide").status, 0);
	for (const args of [
		["--places", "multi"],
		["--components", "observers"],
		["--state", "reflex"],
		["--colour", "red"],
	]) {
		const run = add(dir, ...args);
		assert.equal(run.status, 1, args.join(" "));
		assert.equal(result(run).ok, false);
		assert.ok(typeof result(run).error === "string");
	}
	assert.equal(recordOf(dir).addOns.state, "charm", "nothing changed");
});

test("without a choice, lists the game's add-ons and what each can be", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game").status, 0);
	const run = add(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	const out = result(run);
	assert.equal(out.addOns.data, "profilestore");
	assert.ok((out.questions.data as string[]).includes("lapis"));
	assert.equal(out.questions.places, undefined, "only the stack's questions");
});

test("refuses outside a starter game, and in a game another version made", () => {
	const empty = path.join(tempDir(), "empty");
	assert.equal(create(path.dirname(empty), "empty", "--start", "empty").status, 0);
	assert.equal(add(empty, "--data", "lapis").status, 1);
	assert.equal(add(tempDir(), "--data", "lapis").status, 1);
	const old = path.join(tempDir(), "old");
	assert.equal(create(path.dirname(old), "old").status, 0);
	const record = recordOf(old);
	fs.writeFileSync(
		path.join(old, ".baseplate/project.json"),
		`${JSON.stringify({ ...record, version: "0.0.1" }, undefined, "\t")}\n`,
	);
	const run = add(old, "--data", "lapis");
	assert.equal(run.status, 1);
	assert.match(result(run).error, /sync/);
});

test("refuses a game that still has a Rogen config, naming it", () => {
	const dir = path.join(tempDir(), "game");
	assert.equal(create(path.dirname(dir), "game").status, 0);
	fs.writeFileSync(path.join(dir, "default.rogen.json"), "{}\n");
	const run = add(dir, "--data", "lapis");
	assert.equal(run.status, 1);
	assert.match(result(run).error, /default\.rogen\.json is no longer supported/);
});
