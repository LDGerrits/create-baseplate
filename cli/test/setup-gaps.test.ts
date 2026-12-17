import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { progress } from "../src/base/progress.ts";
import { explained, nextSteps, setupCommand } from "../src/commands/create/next-steps.ts";
import { hasGitIdentity, markScripts } from "../src/domain/game/git.ts";
import { miseInstallCommand, noMiseMessage } from "../src/domain/game/mise.ts";

test("progress without a terminal writes each step once, not a spinner's frames", (t) => {
	const lines: string[] = [];
	t.mock.method(process.stdout, "write", (text: string) => lines.push(text) > 0);
	const steps = progress(false, false);
	steps.start("Installing");
	steps.message("Installing the packages");
	steps.stop("Installed");
	t.mock.restoreAll();
	assert.deepEqual(lines, ["Installing\n", "Installing the packages\n", "Installed\n"]);
});

test("progress for --json writes nothing", (t) => {
	const write = t.mock.method(process.stdout, "write", () => true);
	const steps = progress(true, true);
	steps.start("a");
	steps.stop("b");
	t.mock.restoreAll();
	assert.equal(write.mock.callCount(), 0);
});

test("the first commit keeps a script executable where git can't see the bit, as on Windows", (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-modes-"));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	spawnSync("git", ["init", "--quiet"], { cwd: dir });
	spawnSync("git", ["config", "core.fileMode", "false"], { cwd: dir });
	fs.mkdirSync(path.join(dir, ".agents/hooks"), { recursive: true });
	fs.writeFileSync(path.join(dir, ".agents/hooks/run"), "#!/bin/sh\n", { mode: 0o644 });
	fs.writeFileSync(path.join(dir, ".agents/hooks/run.ps1"), "# not a script for sh\n");
	fs.writeFileSync(path.join(dir, "README.md"), "# A game\n");
	spawnSync("git", ["add", "--all"], { cwd: dir });
	const modes = () =>
		spawnSync("git", ["ls-files", "--stage"], { cwd: dir, encoding: "utf8" })
			.stdout.trim()
			.split("\n")
			.map((line) => `${line.split(" ")[0]} ${line.split("\t")[1]}`);
	markScripts(dir, "linux");
	assert.ok(modes().includes("100644 .agents/hooks/run"), "elsewhere git reads the bit itself");
	markScripts(dir, "win32");
	assert.deepEqual(modes(), ["100755 .agents/hooks/run", "100644 .agents/hooks/run.ps1", "100644 README.md"]);
});

test("hasGitIdentity needs a name and an email, from git's config or the environment", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-ident-"));
	spawnSync("git", ["init", "--quiet"], { cwd: dir });
	const env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(dir, "none"), GIT_CONFIG_NOSYSTEM: "1" };
	const saved = { ...process.env };
	Object.assign(process.env, env);
	try {
		const bare = { GIT_AUTHOR_NAME: "", GIT_AUTHOR_EMAIL: "" };
		assert.equal(hasGitIdentity(dir, bare), false);
		assert.equal(hasGitIdentity(dir, { GIT_AUTHOR_NAME: "Ada", GIT_AUTHOR_EMAIL: "ada@example.com" }), true);
		spawnSync("git", ["config", "user.name", "Ada"], { cwd: dir });
		assert.equal(hasGitIdentity(dir, bare), false);
		spawnSync("git", ["config", "user.email", "ada@example.com"], { cwd: dir });
		assert.equal(hasGitIdentity(dir, bare), true);
	} finally {
		process.env = saved;
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("the dev step reads on its own when there is no play step before it", () => {
	const shown = (installed: boolean) =>
		stripVTControlCharacters(
			nextSteps(process.cwd(), { installed, setup: "npx create-baseplate@1.2.3 setup", commit: false, place: "" })
				.map(explained)
				.join("\n"),
		);
	assert.match(shown(true), /mise run dev +or in Studio/);
	assert.match(shown(false), /mise run dev +play it in Studio/);
});

test("without a git identity the next steps set one before the first commit", () => {
	const steps = nextSteps(process.cwd(), {
		installed: true,
		setup: "npx create-baseplate@1.2.3 setup",
		commit: true,
		identity: false,
		place: "",
	});
	const commit = steps.findIndex((step) => step.startsWith("git add"));
	assert.ok(steps.indexOf('git config --global user.name "Your Name"') < commit);
	assert.ok(steps.indexOf("git config --global user.email you@example.com") < commit);
});

test("a game that isn't installed takes one command to set up, whatever is left to do", () => {
	const state = { installed: false, setup: "npx create-baseplate@1.2.3 setup", commit: true, place: "" };
	assert.deepEqual(nextSteps(process.cwd(), state), ["npx create-baseplate@1.2.3 setup", "mise run dev"]);
});

test("the setup command runs the create-baseplate that made the game, the way it was run", () => {
	const fromNpm = "/home/a/.npm/_npx/1f/node_modules/create-baseplate/dist/index.js";
	assert.equal(setupCommand("1.2.3", fromNpm, "npm/11.0.0 node/v24"), "npx create-baseplate@1.2.3 setup");
	assert.equal(setupCommand("1.2.3", fromNpm, "pnpm/12.0.0 node/v24"), "pnpm dlx create-baseplate@1.2.3 setup");
	assert.equal(
		setupCommand("1.2.3", "/home/a/my code/cli/dist/index.js", ""),
		"node '/home/a/my code/cli/dist/index.js' setup",
	);
});

test("without mise the message gives the platform's install command", () => {
	assert.equal(miseInstallCommand("linux"), "curl https://mise.run | sh");
	assert.equal(miseInstallCommand("win32"), "winget install jdx.mise");
	assert.match(noMiseMessage("darwin"), /`curl https:\/\/mise\.run \| sh`/);
});

test("a game below the current folder is a relative cd; one outside it is the absolute path", () => {
	const state = { installed: false, setup: "setup", commit: true, place: "" };
	const inside = path.join(process.cwd(), "my game");
	assert.equal(nextSteps(inside, state)[0], "cd 'my game'");
	const outside = path.resolve(process.cwd(), "..", "..", "elsewhere", "my-game");
	assert.equal(nextSteps(outside, state)[0], `cd ${outside}`);
});
