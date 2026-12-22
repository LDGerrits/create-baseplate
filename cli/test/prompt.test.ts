import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { CLI, recordOf, tempDir, test } from "./helpers.ts";

// util-linux's script takes the command with -c; the BSD one on macOS takes it after the file, and has no --version.
const flavour = (() => {
	if (spawnSync("script", ["--version"]).status === 0) return "util-linux";
	if (spawnSync("script", ["-q", "/dev/null", "true"], { stdio: "ignore" }).status === 0) return "bsd";
	return undefined;
})();
const hasScript = flavour !== undefined;
const inTerminal = (command: string) =>
	flavour === "bsd" ? ["-q", "/dev/null", "sh", "-c", command] : ["-qec", command, "/dev/null"];

test("rejects a bad name before asking anything", { skip: !hasScript }, () => {
	const cwd = tempDir();
	const run = spawnSync("script", inTerminal(`stty cols 120 rows 40; node ${CLI} ___`), {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 120_000,
	});
	assert.equal(run.status, 1, "exits at once, without waiting for answers");
	assert.match(run.stdout, /can't name the game/);
	assert.doesNotMatch(run.stdout, /Which UI library/);
});

interface Turn {
	waitFor: RegExp;
	send: string;
}

/**
 * Runs `command` in a terminal, and types into it. The BSD script reads neither the socket Node gives a child nor a
 * FIFO, only a pipe, so `cat` hands it what is typed. The empty line after it ends that `cat`.
 */
function terminal(command: string, options: { cwd: string; env: NodeJS.ProcessEnv }) {
	if (flavour !== "bsd") {
		const child = spawn("script", inTerminal(command), options);
		child.stdin.on("error", () => {});
		return { child, type: (text: string) => child.stdin.write(text) };
	}
	const typed = path.join(tempDir(), "typed");
	spawnSync("mkfifo", [typed]);
	const fd = fs.openSync(typed, "r+");
	const piped = `cat '${typed}' | { script -q /dev/null sh -c "$1"; status=$?; exec 0<&-; echo > '${typed}'; exit $status; }`;
	const child = spawn("sh", ["-c", piped, "sh", command], options);
	child.on("close", () => fs.closeSync(fd));
	return { child, type: (text: string) => fs.writeSync(fd, text) };
}

const atTerminal = (
	cwd: string,
	args: string,
	turns: Turn[],
	{ cols = 120, timeout = 120_000, cli = CLI, env = {} } = {},
) =>
	new Promise<{ shown: string; status: number | null }>((resolve, reject) => {
		const { child, type } = terminal(`stty cols ${cols} rows 40; node ${cli} ${args}`, {
			cwd,
			env: { ...process.env, ...env },
		});
		let raw = "";
		let seen = 0;
		let next = 0;
		const shown = () => stripVTControlCharacters(raw);
		const timer = setTimeout(() => {
			child.kill();
			const waiting = turns[next]?.waitFor ?? "the CLI to end";
			reject(new Error(`timed out after ${timeout} ms waiting for ${waiting}. Shown so far:\n${shown()}`));
		}, timeout);
		child.stdout.on("data", (chunk: Buffer) => {
			raw += chunk.toString("utf8");
			// Each question is looked for only after the one before it: its text can repeat as the screen redraws.
			for (let turn = turns[next]; turn !== undefined; turn = turns[next]) {
				const at = shown().slice(seen).search(turn.waitFor);
				if (at === -1) return;
				seen = shown().length;
				next++;
				type(turn.send);
			}
		});
		child.on("close", (status) => {
			clearTimeout(timer);
			const waiting = turns[next]?.waitFor;
			if (waiting === undefined) resolve({ shown: shown(), status });
			else reject(new Error(`the CLI ended (exit ${status}) before showing ${waiting}. Shown:\n${shown()}`));
		});
	});

test("a terminal run fails when the CLI ends before a question it waits for", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	const ends = path.join(cwd, "ends.js");
	fs.writeFileSync(ends, "process.exit(1);\n");
	await assert.rejects(
		atTerminal(cwd, "", [{ waitFor: /What.s your game called/, send: "\r" }], { cli: ends }),
		/the CLI ended \(exit 1\) before showing/,
	);
});

const NO = "\u001b[C\r";
const here = /Create your game in this folder/;
const called = /What.s your game called/;
const folderWithFile = (...parts: string[]) => {
	const dir = path.join(tempDir(), ...parts);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, "file.txt"), "");
	return dir;
};
const takenFolder = () => {
	const cwd = folderWithFile();
	fs.mkdirSync(path.join(cwd, "taken"));
	fs.writeFileSync(path.join(cwd, "taken/file.txt"), "");
	return cwd;
};

test("takes a folder typed at the prompt that only --name can name", { skip: !hasScript }, async () => {
	const cwd = folderWithFile();
	const { shown } = await atTerminal(cwd, "--name coin-rush", [
		{ waitFor: called, send: "Coin Rush\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.doesNotMatch(shown, /can't name the game/);
});

test("offers the current folder when it is empty, and names the game after it", { skip: !hasScript }, async () => {
	const cwd = path.join(tempDir(), "Coin Rush");
	fs.mkdirSync(cwd);
	const { shown } = await atTerminal(cwd, "", [
		{ waitFor: here, send: "\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.match(shown, /Create your game in this folder \(coin-rush\)\?/);
	assert.match(shown, /Creating coin-rush in this folder/);
	assert.doesNotMatch(shown, /game called/, "the name is the folder's");
});

test("asks for the name when the current folder isn't taken", { skip: !hasScript }, async () => {
	const cwd = path.join(tempDir(), "coin-rush");
	fs.mkdirSync(cwd);
	const { shown } = await atTerminal(cwd, "", [
		{ waitFor: here, send: NO },
		{ waitFor: called, send: "Coin Rush\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.match(shown, /Creating it as coin-rush/);
	assert.doesNotMatch(shown, /Creating coin-rush in this folder/);
});

test("treats a fresh clone as empty, and skips the question for a folder with files", {
	skip: !hasScript,
}, async () => {
	const clone = path.join(tempDir(), "clone");
	fs.mkdirSync(clone);
	fs.writeFileSync(path.join(clone, "README.md"), "# clone\n");
	fs.writeFileSync(path.join(clone, "LICENSE"), "");
	const git = (...args: string[]) => spawnSync("git", args, { cwd: clone });
	git("init", "--quiet");
	git("add", "--all");
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--message", "Initial commit");
	const fresh = await atTerminal(clone, "", [
		{ waitFor: here, send: "\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.match(fresh.shown, /Its README\.md becomes the game's; git keeps the old/);
	assert.match(fresh.shown, /Creating clone in this folder/);
	const busy = await atTerminal(folderWithFile("busy"), "", [{ waitFor: called, send: "\u0003" }]);
	assert.doesNotMatch(busy.shown, /Create your game in this folder/);
});

test("Ctrl-C at a question exits as an interrupted command does", { skip: !hasScript }, async () => {
	const { status } = await atTerminal(folderWithFile("busy"), "", [{ waitFor: called, send: "\u0003" }]);
	assert.equal(status, 130);
});

test("Ctrl-C during the install says the game isn't ready, and how to finish it", { skip: !hasScript }, async () => {
	const bin = tempDir();
	const mise = '#!/bin/sh\n[ "$1" = install ] && exec sleep 30\nexit 0\n';
	fs.writeFileSync(path.join(bin, "mise"), mise, { mode: 0o755 });
	const { shown, status } = await atTerminal(
		tempDir(),
		"coin-rush --yes",
		[{ waitFor: /Installing the tools/, send: "\u0003" }],
		{ env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } },
	);
	assert.equal(status, 130);
	assert.match(shown, /Stopped before the game was ready[\s\S]* setup/);
});

test("takes . as the current folder without advertising it", { skip: !hasScript }, async () => {
	const cwd = path.join(tempDir(), "coin-rush");
	fs.mkdirSync(cwd);
	const { shown } = await atTerminal(cwd, "", [
		{ waitFor: here, send: NO },
		{ waitFor: called, send: ".\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.match(shown, /Creating coin-rush in this folder/);
	assert.doesNotMatch(shown, /for this one|\(\. /);
});

test("takes an answer that looks like a path as a folder named by its last part", { skip: !hasScript }, async () => {
	const cwd = folderWithFile();
	const { shown } = await atTerminal(cwd, "", [
		{ waitFor: called, send: "games/Coin Rush\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.match(shown, /Creating it as coin-rush/);
	assert.doesNotMatch(shown, /already has files/);
});

test("a typed name whose folder has files can still get the game in a new folder inside it", {
	skip: !hasScript,
}, async () => {
	const cwd = takenFolder();
	const { shown, status } = await atTerminal(
		cwd,
		"--language luau --start empty --no-install --no-git --agents claude",
		[
			{ waitFor: called, send: "taken\r" },
			{ waitFor: /taken already has files in it/, send: "\u001b[A\r" },
		],
	);
	assert.match(shown, /Create the game in a new folder inside it \(taken\/taken\)/);
	assert.match(shown, /Choose another name/);
	assert.doesNotMatch(shown, /Luau or TypeScript/);
	assert.equal(status, 0, shown);
	assert.ok(fs.existsSync(path.join(cwd, "taken/taken/.baseplate/project.json")));
	assert.equal(fs.readFileSync(path.join(cwd, "taken/file.txt"), "utf8"), "", "the files stay as they were");
});

test("a typed name whose folder has files goes back to the name by default", { skip: !hasScript }, async () => {
	const { shown } = await atTerminal(takenFolder(), "", [
		{ waitFor: called, send: "taken\r" },
		{ waitFor: /already has files in it/, send: "\r" },
		{ waitFor: called, send: "\u0003" },
	]);
	assert.doesNotMatch(shown, /Luau or TypeScript/);
});

test("a folder given as an argument with files asks the same, in a terminal", { skip: !hasScript }, async () => {
	const { shown } = await atTerminal(takenFolder(), "taken", [
		{ waitFor: /taken already has files in it/, send: "\u001b[B\r" },
		{ waitFor: called, send: "\u0003" },
	]);
	assert.doesNotMatch(shown, /Luau or TypeScript/);
});

test("still refuses a file where a folder goes, at the prompt", { skip: !hasScript }, async () => {
	const { shown } = await atTerminal(folderWithFile(), "", [
		{ waitFor: called, send: "file.txt\r" },
		{ waitFor: /is a file/, send: "\u0003" },
	]);
	assert.doesNotMatch(shown, /already has files in it/);
});

test("asks only the game's shape, and takes the default libraries", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(
		cwd,
		"--no-install",
		[
			{ waitFor: here, send: NO },
			{ waitFor: called, send: "Coin Rush\r" },
			{ waitFor: /Will you be using Luau or TypeScript/, send: "\r" },
			{ waitFor: /Start from a starter game, or an empty project/, send: "\r" },
			{ waitFor: /one place, or several/, send: "\r" },
			{ waitFor: /Which coding agents will you use/, send: "\r" },
			{ waitFor: /initialize a Git repository/, send: "\u001b[C\r" },
		],
		{ cols: 160 },
	);
	assert.equal(status, 0, shown);
	assert.match(shown, /\| _ \) {3}\/_\\/, "the title");
	assert.match(shown, /Creating it as coin-rush/, "a name with spaces becomes the folder's");
	assert.doesNotMatch(shown, /map live in files|Which UI library|client state\?|Asphalt/, "the rest are flags");
	assert.match(shown, /Next steps ─/, "the next steps close the prompt's frame");
	assert.match(shown, /└ {2}Open the folder with your coding agent/);
	assert.doesNotMatch(shown, /Install the tools/, "--no-install answers that");
	const dir = path.join(cwd, "coin-rush");
	const record = recordOf(dir);
	assert.equal(record.language, "luau");
	assert.equal(record.addOns.places, "single");
	assert.equal(record.addOns.managed, "full", "the map lives in files");
	assert.ok(!fs.existsSync(path.join(dir, "package.json")), "a Luau game has no package.json");
	assert.ok(!fs.existsSync(path.join(dir, ".git")), "answered no to git");
});

test("an empty project asks no stack questions, and records where it started", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(
		cwd,
		"coin-rush --no-install --no-git",
		[
			{ waitFor: /Will you be using Luau or TypeScript/, send: "\r" },
			{ waitFor: /Start from a starter game, or an empty project/, send: "\u001b[B\r" },
			{ waitFor: /Which coding agents will you use/, send: "\r" },
		],
		{ cols: 120 },
	);
	assert.equal(status, 0, shown);
	assert.match(
		shown,
		/◆ {2}Start from a starter game, or an empty project\?\s+│ {2}● A starter game\s+│ {2}○ An empty project/,
	);
	assert.doesNotMatch(shown, /one place, or several|Which UI library/);
	const record = recordOf(path.join(cwd, "coin-rush"));
	assert.equal(record.start, "empty");
	assert.equal(record.addOns, undefined);
	assert.ok(fs.existsSync(path.join(cwd, "coin-rush/default.project.json")));
});

test("a flag only a starter takes implies the starter: the start question is skipped", {
	skip: !hasScript,
}, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(cwd, "coin-rush --language luau --places multi --no-install --no-git", [
		{ waitFor: /Which coding agents will you use/, send: "\r" },
	]);
	assert.equal(status, 0, shown);
	assert.doesNotMatch(shown, /Start from a starter game, or an empty project/);
	assert.equal(recordOf(path.join(cwd, "coin-rush")).start, "starter");
});

test("--help lists the game's shape as flags, and no library", () => {
	const help = spawnSync("node", [CLI, "--help"], { encoding: "utf8" }).stdout.replace(/\s+/g, " ");
	assert.match(help, /--places <layout> one place or several: single \(default\), multi/);
	assert.match(help, /--managed <mode> where the map lives/);
	assert.match(help, /--language <language> the game's language/);
	assert.doesNotMatch(help, /--(ui|state|data|components|assets) </);
});

const robloxProject = () => {
	const dir = path.join(tempDir(), "old-game");
	fs.mkdirSync(path.join(dir, "src"), { recursive: true });
	fs.writeFileSync(
		path.join(dir, "default.project.json"),
		JSON.stringify({ name: "old-game", tree: { $className: "DataModel", ServerScriptService: { $path: "src" } } }),
	);
	fs.writeFileSync(path.join(dir, "src/init.server.luau"), 'print("hi")\n');
	return dir;
};

test("run in a Roblox project, offers to add Baseplate and skips a new game's questions", {
	skip: !hasScript,
}, async () => {
	const { shown } = await atTerminal(robloxProject(), "--language typescript", [
		{ waitFor: /This folder already holds a Roblox project\. What should Baseplate do/, send: "\r" },
		{ waitFor: /Which coding agents will you use/, send: "\u0003" },
	]);
	assert.match(shown, /Ignoring --language: only a new game takes it/);
	assert.doesNotMatch(shown, /game called|Luau or TypeScript|starter game|one place, or several/);
});

test("run in a Roblox project without a terminal, points to adopt instead of creating a game inside it", () => {
	const cwd = robloxProject();
	const run = spawnSync("node", [CLI, "--json", "--no-install"], { cwd, encoding: "utf8" });
	assert.equal(run.status, 1);
	assert.match(JSON.parse(run.stdout).error, /This folder holds a Roblox project\. .*index\.js adopt/);
	assert.ok(!fs.existsSync(path.join(cwd, "my-game")));
});

test("run in a Baseplate game, points to setup until it is installed, then to upgrade", () => {
	const cwd = robloxProject();
	fs.mkdirSync(path.join(cwd, ".baseplate"));
	fs.writeFileSync(path.join(cwd, ".baseplate/project.json"), JSON.stringify({ language: "luau", agents: [] }));
	const half = spawnSync("node", [CLI, "--json"], { cwd, encoding: "utf8" });
	assert.match(JSON.parse(half.stdout).error, /is a Baseplate game already\. .*index\.js setup`/);
	fs.mkdirSync(path.join(cwd, ".baseplate/tooling/node_modules"), { recursive: true });
	fs.writeFileSync(path.join(cwd, ".baseplate/tooling/node_modules/.modules.yaml"), "");
	const run = spawnSync("node", [CLI, "--json", "--no-install"], { cwd, encoding: "utf8" });
	assert.match(JSON.parse(run.stdout).error, /is a Baseplate game already\. .*`mise run upgrade`/);
	fs.writeFileSync(path.join(cwd, ".baseplate/project.json"), JSON.stringify({ adopted: "tools" }));
	const tools = spawnSync("node", [CLI, "--json", "--no-install"], { cwd, encoding: "utf8" });
	assert.match(JSON.parse(tools.stdout).error, /index\.js adopt/, "a project with the tools alone can take the rest");
});
