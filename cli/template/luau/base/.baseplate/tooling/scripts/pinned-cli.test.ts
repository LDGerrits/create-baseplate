import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const SCRIPTS = import.meta.dirname;

/** A game pinning `version`, whose agent files are `filesVersion`'s, and a stand-in build of create-baseplate that records its arguments. */
function game(version: string, filesVersion: string) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "pinned-cli-"));
	fs.writeFileSync(path.join(root, "mise.toml"), "");
	fs.mkdirSync(path.join(root, ".baseplate"));
	fs.writeFileSync(path.join(root, ".baseplate", "project.json"), JSON.stringify({ language: "luau", version }));
	fs.writeFileSync(
		path.join(root, ".baseplate", "agent-files.json"),
		JSON.stringify({ version: filesVersion, files: {} }),
	);
	const calls = path.join(root, "calls.json");
	const build = path.join(root, "build.mjs");
	fs.writeFileSync(
		build,
		`import fs from "node:fs";\nfs.writeFileSync(${JSON.stringify(calls)}, JSON.stringify(process.argv.slice(2)));\nconsole.log("from the build");\n`,
	);
	const run = (script: string, ...args: string[]) => {
		const { CI: _, ...env } = process.env;
		return spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], {
			cwd: root,
			encoding: "utf8",
			env: { ...env, BASEPLATE_CLI: build },
		});
	};
	const called = () => JSON.parse(fs.readFileSync(calls, "utf8")) as string[];
	return { root, run, called };
}

test("BASEPLATE_CLI runs a build of create-baseplate for the docs, instead of the version from npm", () => {
	const { root, run, called } = game("9.9.9", "9.9.9");
	try {
		const doc = run("doc.ts", "testing");
		assert.equal(doc.status, 0, doc.stderr);
		assert.deepEqual(called(), ["doc", "testing"]);
		assert.match(doc.stdout, /from the build/);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("BASEPLATE_CLI runs a build of create-baseplate for the sync when the pin moved", () => {
	const { root, run, called } = game("9.9.9", "1.0.0");
	try {
		const sync = run("agent-files.ts");
		assert.equal(sync.status, 0, sync.stdout + sync.stderr);
		assert.deepEqual(called(), ["sync"]);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
