import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { CLI, tempDir } from "./helpers.ts";

const hasScript = spawnSync("script", ["--version"]).status === 0;
test("rejects a bad name before asking anything", { skip: !hasScript }, () => {
	const cwd = tempDir();
	const run = spawnSync("script", ["-qec", `stty cols 120 rows 40; node ${CLI} "Bad Name"`, "/dev/null"], {
		cwd,
		encoding: "utf8",
		timeout: 10_000,
	});
	assert.equal(run.status, 1, "exits at once, without waiting for answers");
	assert.match(run.stdout, /can't name the game/);
	assert.doesNotMatch(run.stdout, /Which UI library/);
});

interface Turn {
	waitFor: RegExp;
	send: string;
}

const atTerminal = (cwd: string, args: string, turns: Turn[], { cols = 120, timeout = 20_000 } = {}) =>
	new Promise<{ shown: string; status: number | null }>((resolve, reject) => {
		const child = spawn("script", ["-qec", `stty cols ${cols} rows 40; node ${CLI} ${args}`, "/dev/null"], { cwd });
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
				child.stdin.write(turn.send);
			}
		});
		child.stdin.on("error", () => {});
		child.on("close", (status) => {
			clearTimeout(timer);
			resolve({ shown: shown(), status });
		});
	});

test("takes a folder typed at the prompt that only --name can name", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	const { shown } = await atTerminal(cwd, "--name coin-rush", [
		{ waitFor: /What will your game be called/, send: "Coin Rush\r" },
		{ waitFor: /Which language/, send: "\u0003" },
	]);
	assert.doesNotMatch(shown, /can't name the game/);
});

test("refuses a folder with files at the prompt, before the other questions", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	fs.mkdirSync(path.join(cwd, "taken"));
	fs.writeFileSync(path.join(cwd, "taken/file.txt"), "");
	const { shown } = await atTerminal(cwd, "", [
		{ waitFor: /What will your game be called/, send: "taken\r" },
		{ waitFor: /already has files in it/, send: "\u0003" },
	]);
	assert.doesNotMatch(shown, /Which language/);
});

test("asks the project's shape, then shows the recommended setup to take in one answer", {
	skip: !hasScript,
}, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(
		cwd,
		"--no-install --no-git",
		[
			{ waitFor: /What will your game be called/, send: "coin-rush\r" },
			{ waitFor: /Which language/, send: "\r" },
			{ waitFor: /One place, or several/, send: "\r" },
			{ waitFor: /Should Rojo manage the whole place/, send: "\r" },
			{ waitFor: /Use the recommended setup/, send: "\r" },
		],
		{ cols: 160 },
	);
	assert.equal(status, 0, shown);
	assert.ok(shown.indexOf("One place, or several") < shown.indexOf("The recommended setup"), "shape first");
	assert.match(shown, /UI {14}Vide {3}\(or React\)/);
	assert.match(shown, /Player data {5}ProfileStore {3}\(or Lapis\)/);
	assert.match(shown, /Asset uploads {3}Asphalt/);
	assert.match(shown, /Every game has Remo for remotes/);
	assert.doesNotMatch(shown, /Which library for client state/, "the recommended setup skips the stack's questions");
	assert.doesNotMatch(shown, /Make it a git repo|Install the tools/, "flags answer those");
	assert.doesNotMatch(shown, /Darklua/, "release builds are a flag only");
	const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "coin-rush/package.json"), "utf8"));
	assert.equal(pkg.baseplate.language, "luau");
	assert.deepEqual(
		[pkg.baseplate.addOns.state, pkg.baseplate.addOns.data, pkg.baseplate.addOns.assets],
		["charm", "profilestore", "asphalt"],
	);
	assert.equal(pkg.baseplate.addOns.places, "single");
});

test("customizing offers every UI library, whatever the later questions recommend", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(
		cwd,
		"coin-rush --language typescript --places single --managed partial --no-install --no-git",
		[
			{ waitFor: /Use the recommended setup/, send: "\u001b[B\r" },
			{ waitFor: /Which UI library/, send: "\u001b[B\r" },
			{ waitFor: /Which library for client state/, send: "\r" },
			{ waitFor: /Which library to save player data/, send: "\r" },
			{ waitFor: /Which library for entities/, send: "\r" },
		],
		{ cols: 160 },
	);
	assert.equal(status, 0, shown);
	assert.match(shown, /Asset uploads {3}none {3}\(or Asphalt\)/, "a partially managed game uploads from Studio");
	assert.doesNotMatch(shown, /Which tool to upload/, "customizing the libraries leaves the tools as recommended");
	const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "coin-rush/package.json"), "utf8"));
	assert.deepEqual(
		[pkg.baseplate.addOns.ui, pkg.baseplate.addOns.state, pkg.baseplate.addOns.data, pkg.baseplate.addOns.assets],
		["vide", "charm", "lapis", "none"],
	);
});

test("refuses flags that can't go together at the prompt, before asking a question with no choice", {
	skip: !hasScript,
}, async () => {
	const cwd = tempDir();
	const withFolder = await atTerminal(cwd, "z/g --ui vide --state reflex --no-install --no-git", []);
	assert.equal(withFolder.status, 1);
	assert.match(withFolder.shown, /Reflex has no Vide binding/);
	assert.doesNotMatch(withFolder.shown, /TypeError|Which language/);
	const { shown } = await atTerminal(cwd, "--ui vide --state reflex --no-install --no-git", [
		{ waitFor: /What will your game be called/, send: "g2\r" },
		{ waitFor: /Which language/, send: "\r" },
	]);
	assert.match(shown, /Reflex has no Vide binding/);
	assert.doesNotMatch(shown, /TypeError|One place, or several/);
});
