import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { markScripts } from "./script-modes.ts";

const repo = (fileMode: boolean) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "script-modes-"));
	spawnSync("git", ["init", "--quiet"], { cwd: dir });
	spawnSync("git", ["config", "core.fileMode", String(fileMode)], { cwd: dir });
	fs.mkdirSync(path.join(dir, ".agents/hooks"), { recursive: true });
	fs.writeFileSync(path.join(dir, ".agents/hooks/run"), "#!/bin/sh\n", { mode: 0o644 });
	fs.writeFileSync(path.join(dir, ".agents/hooks/run.cmd"), "@rem not for sh\n");
	fs.writeFileSync(path.join(dir, "README.md"), "# A game\n");
	spawnSync("git", ["add", "--all"], { cwd: dir });
	return dir;
};

const modes = (dir: string) =>
	spawnSync("git", ["ls-files", "--stage"], { cwd: dir, encoding: "utf8" })
		.stdout.trim()
		.split("\n")
		.map((line) => `${line.split(" ")[0]} ${line.split("\t")[1]}`);

test("a staged script gets its executable bit where git ignores the bit on disk, as on Windows", (t) => {
	const dir = repo(false);
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	markScripts(dir);
	assert.deepEqual(modes(dir), ["100755 .agents/hooks/run", "100644 .agents/hooks/run.cmd", "100644 README.md"]);
});

test("where git reads the bit from disk, a script keeps the mode it has there", (t) => {
	const dir = repo(true);
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	markScripts(dir);
	assert.ok(modes(dir).includes("100644 .agents/hooks/run"));
});
