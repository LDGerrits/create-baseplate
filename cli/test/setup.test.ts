import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { CLI, GIT_IDENTITY, saveRecord, tempDir } from "./helpers.ts";

const posix = { skip: process.platform === "win32" };

// A game as create-baseplate leaves it when mise is missing: files and a repo, nothing committed.
function uninstalledGame(tools = ['node = "24.0.0"'], locked = tools) {
	const dir = tempDir();
	fs.mkdirSync(path.join(dir, ".baseplate"));
	saveRecord(dir, {
		name: "coin-rush",
		version: "0.0.0",
		language: "luau",
		start: "starter",
		addOns: { places: "single" },
		agents: [],
	});
	fs.writeFileSync(path.join(dir, "mise.toml"), `[tools]\n${tools.join("\n")}\n`);
	fs.writeFileSync(
		path.join(dir, "mise.lock"),
		locked.map((line) => `[[tools.${line.split(" ")[0]}]]\nversion = "1"\n`).join("\n"),
	);
	spawnSync("git", ["init", "--quiet"], { cwd: dir });
	return dir;
}

function fakeMise(exit = 0) {
	const bin = tempDir();
	const calls = path.join(bin, "calls");
	fs.writeFileSync(
		path.join(bin, "mise"),
		`#!/bin/sh\n[ "$1" = --version ] && exit 0\necho "$*" >> '${calls}'\nexit ${exit}\n`,
		{ mode: 0o755 },
	);
	return { bin, calls: () => (fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").trim().split("\n") : []) };
}

const setup = (cwd: string, env: Record<string, string>) =>
	spawnSync(process.execPath, [CLI, "setup"], { cwd, encoding: "utf8", env: { ...process.env, ...env } });

const withMise = (bin: string) => ({ ...GIT_IDENTITY, PATH: `${bin}${path.delimiter}${process.env.PATH}` });

const commits = (dir: string) => spawnSync("git", ["log", "--oneline"], { cwd: dir, encoding: "utf8" }).stdout;

test("a game whose install fails is created and committed, and fails with what finishes it", posix, () => {
	const cwd = tempDir();
	const args = [CLI, "game", "--start", "empty", "--language", "luau", "--json"];
	const env = { ...process.env, ...withMise(fakeMise(1).bin) };
	const run = spawnSync(process.execPath, args, { cwd, encoding: "utf8", env });
	assert.equal(run.status, 1, run.stderr);
	const result = JSON.parse(run.stdout) as Record<string, unknown>;
	assert.deepEqual([result.ok, result.created, result.installed], [false, true, false]);
	assert.match(String(result.error), /^The install failed.*\nmise trust --quiet \. failed/);
	assert.match(String(result.nextSteps), /index\.js setup/);
});

test("setup installs the game, makes the first commit and says how to play it", posix, () => {
	const dir = uninstalledGame();
	const mise = fakeMise();
	const run = setup(dir, withMise(mise.bin));
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.deepEqual(mise.calls().slice(0, 2), ["trust --quiet .", "install --quiet"]);
	assert.ok(mise.calls().includes("run install"));
	assert.match(commits(dir), /Initial commit from create-baseplate/);
	assert.match(run.stdout, /mise run dev/);
});

test("stopping setup stops what it runs, and says how to finish", posix, async () => {
	const dir = uninstalledGame();
	const bin = tempDir();
	const pid = path.join(bin, "pid");
	const mise = `#!/bin/sh\n[ "$1" = install ] || exit 0\necho $$ > '${pid}'\nexec sleep 30\n`;
	fs.writeFileSync(path.join(bin, "mise"), mise, { mode: 0o755 });
	const child = spawn(process.execPath, [CLI, "setup"], { cwd: dir, env: { ...process.env, ...withMise(bin) } });
	let stderr = "";
	child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
	const closed = new Promise((resolve) => child.on("close", resolve));
	while (!fs.existsSync(pid) || fs.readFileSync(pid, "utf8") === "") await setTimeout(20);
	child.kill("SIGINT");
	assert.equal(await closed, 130);
	assert.match(stderr, /Run setup again to finish/);
	const running = () => spawnSync("kill", ["-0", fs.readFileSync(pid, "utf8").trim()]).status === 0;
	for (const end = Date.now() + 15_000; running() && Date.now() < end; ) await setTimeout(20);
	assert.ok(!running(), "mise is still running");
});

test("setup installs a project Baseplate was added to, leaving its packages and its commits to it", posix, () => {
	const dir = uninstalledGame();
	saveRecord(dir, { name: "old-game", version: "0.0.0", language: "typescript", adopted: "agents", agents: [] });
	fs.writeFileSync(path.join(dir, "package.json"), "{}");
	const mise = fakeMise();
	const run = setup(dir, withMise(mise.bin));
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(mise.calls().includes("run install"));
	assert.ok(!mise.calls().some((call) => call.startsWith("exec -- pnpm install --frozen")), mise.calls().join("\n"));
	assert.equal(commits(dir), "");
	assert.match(run.stdout, /mise run check/);
});

test("setup locks the tools mise.lock doesn't record yet", posix, () => {
	const dir = uninstalledGame(['node = "24.0.0"', 'asphalt = "1.0.0"'], ['node = "24.0.0"']);
	const mise = fakeMise();
	assert.equal(setup(dir, withMise(mise.bin)).status, 0);
	assert.deepEqual(mise.calls().slice(0, 3), ["trust --quiet .", "lock", "install --quiet"]);
});

test("setup in a committed game installs it and leaves its history, files and lockfile alone", posix, () => {
	const dir = uninstalledGame();
	fs.writeFileSync(path.join(dir, "biome.json"), "{}\n");
	fs.writeFileSync(path.join(dir, "package.json"), "{}\n");
	const git = (...args: string[]) => spawnSync("git", args, { cwd: dir, env: { ...process.env, ...GIT_IDENTITY } });
	git("add", "--all");
	git("commit", "--quiet", "--message", "mine");
	fs.writeFileSync(path.join(dir, "wip.txt"), "not ready\n");
	const mise = fakeMise();
	const run = setup(dir, withMise(mise.bin));
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.equal(commits(dir).trim().split("\n").length, 1);
	assert.ok(!mise.calls().some((call) => call.includes("biome")), "no formatting of work in progress");
	assert.ok(mise.calls().includes("exec -- pnpm install --frozen-lockfile --silent"));
	assert.match(run.stdout, /mise run check/);
});

test("setup stops at a failed install, uncommitted", posix, () => {
	const dir = uninstalledGame();
	const run = setup(dir, withMise(fakeMise(1).bin));
	assert.equal(run.status, 1);
	assert.match(run.stdout + run.stderr, /mise trust --quiet \. failed/);
	assert.equal(commits(dir), "");
});

test("setup says how to tell git who you are, then to run it again", posix, () => {
	const dir = uninstalledGame();
	const run = setup(dir, {
		...withMise(fakeMise().bin),
		GIT_AUTHOR_NAME: "",
		GIT_AUTHOR_EMAIL: "",
		GIT_CONFIG_GLOBAL: path.join(dir, "none"),
		GIT_CONFIG_NOSYSTEM: "1",
	});
	assert.equal(run.status, 1);
	assert.match(run.stdout + run.stderr, /git config --global user\.name/);
	assert.match(run.stdout + run.stderr, /setup again/);
});

test("setup without mise and without a terminal gives the install command", posix, () => {
	const dir = uninstalledGame();
	const run = setup(dir, { PATH: "/usr/bin:/bin", HOME: tempDir() });
	assert.equal(run.status, 1);
	assert.match(run.stdout + run.stderr, /curl https:\/\/mise\.run \| sh/);
});

test("setup refuses a folder that isn't a game", () => {
	const run = setup(tempDir(), {});
	assert.equal(run.status, 1);
	assert.match(run.stdout + run.stderr, /No game here/);
});
