import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";

test("--controls and --actions without --story are refused, not ignored", () => {
	for (const option of ["--controls", "--actions"]) {
		const run = spawnSync("node", [path.join(import.meta.dirname, "ui.ts"), "--filter", "Counter", option, "{}"], {
			encoding: "utf8",
		});
		assert.equal(run.status, 1, run.stdout + run.stderr);
		assert.match(run.stdout, new RegExp(`${option} sets up one story: add --story <path>\\.story\\.(luau|tsx)`));
	}
});
