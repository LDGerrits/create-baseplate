import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "./spawn.ts";

test("passes an argument with spaces whole, and has an error only when the program didn't start", () => {
	const ran = spawnSync("node", ["-p", "process.argv[1]", "a b"], { encoding: "utf8" });
	assert.equal(ran.stdout.trim(), "a b");
	assert.equal(ran.error, undefined);
	assert.ok(spawnSync("no-such-program", []).error instanceof Error);
});
