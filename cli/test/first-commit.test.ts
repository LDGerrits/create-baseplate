import assert from "node:assert/strict";
import { test } from "node:test";
import { firstCommit } from "../src/commands/create/outcome.ts";

test("firstCommit makes no commit without a repo", () => {
	assert.deepEqual(firstCommit({ state: "off" }, { state: "installed" }, true), { state: "no-repo" });
	assert.deepEqual(firstCommit({ state: "skipped", reason: "x" }, { state: "installed" }, true), { state: "no-repo" });
});

test("firstCommit commits now when installed, so the commit hook runs the check", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "installed" }, true), {
		state: "now",
		checked: true,
	});
});

test("firstCommit commits unchecked when nothing is installed and the lockfiles hold", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "off" }, true), { state: "now", checked: false });
});

test("firstCommit waits for an install when the project's lockfile is missing", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "failed", error: "x" }, false), {
		state: "no-lockfile",
	});
});

test("firstCommit waits for git to know who commits", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "installed" }, true, false), { state: "no-identity" });
	assert.deepEqual(firstCommit({ state: "off" }, { state: "installed" }, true, false), { state: "no-repo" });
});
