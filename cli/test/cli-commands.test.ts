import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { oneTypoFrom } from "../src/base/typo.ts";
import { CLI, tempDir } from "./helpers.ts";

test("oneTypoFrom counts one letter added, dropped, changed, or a swapped pair", () => {
	for (const typo of ["adpot", "adop", "adoptt", "adapt"]) assert.ok(oneTypoFrom(typo, "adopt"), typo);
	assert.ok(!oneTypoFrom("song", "sync"), "a word two letters off is a name, not a typo");
	assert.ok(!oneTypoFrom("adopt", "adopt"));
});

const run = (cwd: string, ...args: string[]) => spawnSync("node", [CLI, ...args], { cwd, encoding: "utf8" });

test("a command typed wrong creates nothing, and help lists the commands", () => {
	const dir = tempDir();
	const typo = run(dir, "adpot", "--json");
	assert.equal(typo.status, 2);
	assert.match(JSON.parse(typo.stdout).error, /did you mean create-baseplate adopt\? .* write \.\/adpot/);
	assert.ok(!fs.existsSync(path.join(dir, "adpot")));

	const help = run(dir, "help");
	assert.equal(help.status, 0);
	assert.match(help.stdout, /adopt \[dir\][\s\S]*sync[\s\S]*doc \[topic\]/);
	assert.ok(!fs.existsSync(path.join(dir, "help")), "help prints help, not a game");

	assert.match(run(dir, "sync", "--help").stdout, /^Usage: create-baseplate sync/);
	const sync = run(dir, "sync");
	assert.equal(sync.status, 1);
	assert.match(sync.stdout, /No game here/);
	assert.ok(!fs.existsSync(path.join(dir, "sync")), "sync outside a game doesn't create one");
	assert.match(run(dir, "doc", "--help").stdout, /Read one with create-baseplate doc <topic>/);
});
