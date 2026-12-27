import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

/** Runs a game with one spec in r-engine, where `during` stands in for what Jest does, before its counts are in. */
function specsThat(during: string, ...args: string[]) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "specs-"));
	const write = (file: string, text: string) => {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	};
	try {
		const mounts = { shared: { $path: "src" }, DevPackages: { $path: "DevPackages" } };
		const tree = { $className: "DataModel", ReplicatedStorage: mounts };
		for (const file of ["default.project.json", "game.project.json"])
			write(file, JSON.stringify({ name: "specs", tree }));
		write("wally.toml", '[dev-dependencies]\nJest = "jsdotlua/jest@=3.10.0"\n');
		write("src/Shop.spec.luau", "return nil\n");
		write("src/Shop.engine.spec.luau", "return nil\n");
		const results = `{
	numPassedTests = 1, numFailedTests = 0, numTotalTests = 1, numRuntimeErrorTestSuites = 0,
	snapshot = { failure = false }, success = true,
}`;
		write(
			"DevPackages/Jest.lua",
			`return { runCLI = function()
	return { await = function()
		${during}
		return true, { results = ${results} }
	end }
end }
`,
		);
		return spawnSync(process.execPath, [path.join(import.meta.dirname, "test.ts"), ...args], {
			cwd: dir,
			encoding: "utf8",
		});
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}
const says = (test: string) => `print("@spec ReplicatedStorage.shared.Shop.spec\\t${test}")`;

test("specs that wait for minutes pass, once Jest has its counts", () => {
	const run = specsThat("task.wait(200)");
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(run.stdout, /✓ jest: 1 passed, 0 failed, 1 total/);
});

test("specs whose simulated time runs out fail, and say where they were", () => {
	const run = specsThat(`${says("shop sells")} task.wait(1e6)`);
	assert.equal(run.status, 1, run.stdout + run.stderr);
	assert.doesNotMatch(run.stdout, /✓/);
	assert.match(run.stdout, /✗ jest: the specs didn't end in their \d+ simulated seconds/);
	assert.match(run.stdout, /ran out in src[\\/]Shop\.spec\.luau, in the test "shop sells"/);
	assert.match(run.stdout, /pass the time in/);

	const loading = specsThat(`${says("")} task.wait(1e6)`);
	assert.equal(loading.status, 1, loading.stdout + loading.stderr);
	assert.match(loading.stdout, /ran out in src[\\/]Shop\.spec\.luau, as it loaded/);
	assert.match(loading.stdout, /never comes/);
});

test("an error in what the tests left running fails them", () => {
	const run = specsThat('task.delay(30, error, "left behind")');
	assert.equal(run.status, 1, run.stdout + run.stderr);
	assert.match(run.stdout, /left behind/);
});

test("an engine spec that never ends doesn't pass in r-engine", () => {
	const run = specsThat("task.wait(1e6)", "--engine-specs");
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(run.stdout, /still needs Roblox \(the specs didn't end in their \d+ simulated seconds\)/);
});
