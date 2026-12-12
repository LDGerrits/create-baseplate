import assert from "node:assert/strict";
import { test } from "node:test";
import { firstCommit } from "../src/commands/create/outcome.ts";

const fresh = { packages: false };

test("firstCommit makes no commit without a repo", () => {
	assert.deepEqual(firstCommit({ state: "off" }, { state: "installed" }, fresh), { state: "no-repo" });
	assert.deepEqual(firstCommit({ state: "skipped", reason: "x" }, { state: "installed" }, fresh), { state: "no-repo" });
});

test("firstCommit commits now when installed, so the commit hook runs the check", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "installed" }, fresh), {
		state: "now",
		checked: true,
	});
});

test("firstCommit commits unchecked when nothing is installed and the lockfiles hold", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "off" }, fresh), { state: "now", checked: false });
});

test("firstCommit waits for an install when the project's lockfile is missing", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "failed", error: "x" }, { packages: true }), {
		state: "waiting",
		unlocked: ["pnpm-lock.yaml doesn't list the packages until `pnpm install`"],
	});
});

test("firstCommit waits for git to know who commits", () => {
	assert.deepEqual(firstCommit({ state: "repo" }, { state: "installed" }, fresh, false), { state: "no-identity" });
	assert.deepEqual(firstCommit({ state: "off" }, { state: "installed" }, fresh, false), { state: "no-repo" });
});
