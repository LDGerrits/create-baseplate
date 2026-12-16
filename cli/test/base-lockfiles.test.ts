import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const BASES = path.resolve(import.meta.dirname, "../template");

// A game is created with `--frozen-lockfile`, so what its lockfile lists is what every creation installs.
test("the TypeScript base's pnpm-lock.yaml lists what its package.json asks for", () => {
	const base = path.join(BASES, "typescript/base");
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "base-lock-"));
	try {
		for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
			fs.copyFileSync(path.join(base, file), path.join(dir, file));
		}
		const run = spawnSync("pnpm", ["install", "--frozen-lockfile", "--lockfile-only", "--ignore-scripts"], {
			cwd: dir,
			encoding: "utf8",
			env: { ...process.env, CI: "true" },
			timeout: 120_000,
		});
		assert.equal(
			run.status,
			0,
			run.error === undefined
				? `Run \`pnpm install --lockfile-only\` in cli/template/typescript/base and commit pnpm-lock.yaml:\n${run.stdout}${run.stderr}`
				: `pnpm install didn't finish: ${run.error.message}\n${run.stdout}${run.stderr}`,
		);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("the Luau base's wally.lock lists what its wally.toml asks for", () => {
	const base = path.join(BASES, "luau/base");
	const manifest = fs.readFileSync(path.join(base, "wally.toml"), "utf8");
	const lock = fs.readFileSync(path.join(base, "wally.lock"), "utf8");
	const wanted = [...manifest.matchAll(/^\w+ = "([^"@]+)@=?([^"]+)"$/gm)].map(
		([, name, version]) => `${name}@${version}`,
	);
	assert.ok(wanted.length > 0);
	const root = lock.split("[[package]]").find((block) => block.includes('name = "local/game"')) ?? "";
	const listed = [...root.matchAll(/"([^"@\]]+@[^"]+)"\]/g)].map(([, entry]) => entry);
	assert.deepEqual(
		[...listed].sort(),
		[...wanted].sort(),
		"Run `wally install` in cli/template/luau/base (the mise-lock workflow does on Renovate's branches) and commit wally.lock",
	);
	for (const entry of wanted) {
		const [name, version] = entry.split("@");
		assert.match(lock, new RegExp(`name = "${name}"\\nversion = "${version}"`), `${entry} has no package entry`);
	}
});
