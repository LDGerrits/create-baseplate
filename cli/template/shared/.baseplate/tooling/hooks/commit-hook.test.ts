import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const HOOK = path.join(import.meta.dirname, "../../../.githooks/pre-commit");

// The PATH it builds from symbolic links to sh and dirname only works outside Windows.
test("the commit hook installs the packages before its script, and finds mise off the PATH or says how to", {
	skip: process.platform === "win32",
}, () => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "commit-hook-"));
	const bin = path.join(home, "bin");
	fs.mkdirSync(bin);
	for (const tool of ["sh", "dirname"]) {
		const found = spawnSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).stdout.trim();
		fs.symlinkSync(found, path.join(bin, tool));
	}
	const commit = () =>
		spawnSync(path.join(bin, "sh"), [HOOK], { encoding: "utf8", env: { PATH: bin, HOME: home }, cwd: home });
	try {
		// The hook finds Homebrew's mise wherever PATH points.
		if (!fs.existsSync("/opt/homebrew/bin/mise")) {
			const missing = commit();
			assert.equal(missing.status, 1);
			assert.match(missing.stderr, /mise isn't on this git client's PATH.*Install it/);
		}

		fs.mkdirSync(path.join(home, ".local/bin"), { recursive: true });
		fs.writeFileSync(path.join(home, ".local/bin/mise"), '#!/bin/sh\necho "$*"\n', { mode: 0o755 });
		const found = commit();
		assert.equal(found.status, 0, found.stderr);
		assert.deepEqual(found.stdout.trim().split("\n"), [
			"run --quiet deps",
			"exec -- node .baseplate/tooling/scripts/pre-commit.ts",
		]);
	} finally {
		fs.rmSync(home, { recursive: true, force: true });
	}
});
