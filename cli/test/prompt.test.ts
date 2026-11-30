import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { CLI, recordOf, tempDir } from "./helpers.ts";

const hasScript = spawnSync("script", ["--version"]).status === 0;
test("rejects a bad name before asking anything", { skip: !hasScript }, () => {
	const cwd = tempDir();
	const run = spawnSync("script", ["-qec", `stty cols 120 rows 40; node ${CLI} ___`, "/dev/null"], {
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
	fs.mkdirSync(path.join(clone, ".git"), { recursive: true });
	fs.writeFileSync(path.join(clone, "README.md"), "# clone\n");
	fs.writeFileSync(path.join(clone, "LICENSE"), "");
	const fresh = await atTerminal(clone, "", [
		{ waitFor: here, send: "\r" },
		{ waitFor: /Luau or TypeScript/, send: "\u0003" },
	]);
	assert.match(fresh.shown, /Creating clone in this folder/);
	const busy = await atTerminal(folderWithFile("busy"), "", [{ waitFor: called, send: "\u0003" }]);
	assert.doesNotMatch(busy.shown, /Create your game in this folder/);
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

test("asks the project's shape, then shows the recommended setup to take in one answer", {
	skip: !hasScript,
}, async () => {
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
			{ waitFor: /folders be laid out/, send: "\r" },
			{ waitFor: /map live in files in git/, send: "\r" },
			{ waitFor: /use the recommended setup/, send: "\r" },
			{ waitFor: /Which coding agents will you use/, send: "\r" },
			{ waitFor: /initialize a Git repository/, send: "\u001b[C\r" },
		],
		{ cols: 160 },
	);
	assert.equal(status, 0, shown);
	assert.match(shown, /\| _ \) {3}\/_\\/, "the title");
	assert.match(shown, /Creating it as coin-rush/, "a name with spaces becomes the folder's");
	assert.ok(shown.indexOf("one place, or several") < shown.indexOf("Recommended setup"), "shape first");
	assert.match(shown, /Next steps ─/, "the next steps close the prompt's frame");
	assert.match(shown, /└ {2}Open the folder with your coding agent/);
	assert.match(shown, /UI {13}Vide {2}or React/);
	assert.match(shown, /Player data {4}ProfileStore {2}or Lapis\s/);
	assert.doesNotMatch(shown, /or none|, none/, "leaving a part out is for choosing each part");
	assert.match(shown, /Asset uploads {2}None {2}or Asphalt\s/, "no Asphalt by default when Studio keeps the map");
	assert.match(shown, /Always {9}Remo, t, Janitor/);
	assert.doesNotMatch(shown, /client state\?/, "the recommended setup skips the stack's questions");
	assert.doesNotMatch(shown, /Install the tools/, "--no-install answers that");
	const dir = path.join(cwd, "coin-rush");
	const record = recordOf(dir);
	assert.equal(record.language, "luau");
	assert.deepEqual([record.addOns.state, record.addOns.data, record.addOns.assets], ["charm", "profilestore", "none"]);
	assert.equal(record.addOns.places, "single");
	assert.equal(record.addOns.layout, "rojo", "Rojo's layout is the one offered first");
	assert.ok(!fs.existsSync(path.join(dir, "package.json")), "a Luau game has no package.json");
	assert.ok(!fs.existsSync(path.join(dir, ".git")), "answered no to git");
});

test("several places take Rogen's layout without asking, and say so", { skip: !hasScript }, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(cwd, "coin-rush --language luau --no-install --no-git", [
		{ waitFor: /Start from a starter game, or an empty project/, send: "\r" },
		{ waitFor: /one place, or several/, send: "\u001b[B\r" },
		{ waitFor: /map live in files in git/, send: "\r" },
		{ waitFor: /use the recommended setup/, send: "\r" },
		{ waitFor: /Which coding agents will you use/, send: "\r" },
	]);
	assert.equal(status, 0, shown);
	assert.match(shown, /Several places are laid out by feature, with Rogen/);
	assert.doesNotMatch(shown, /folders be laid out/);
	const record = recordOf(path.join(cwd, "coin-rush"));
	assert.deepEqual([record.addOns.places, record.addOns.layout], ["multi", "rogen"]);
});

test("choosing each part offers every UI library, whatever the later questions recommend", {
	skip: !hasScript,
}, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(
		cwd,
		"coin-rush --language typescript --places single --managed partial --no-install --no-git",
		[
			{ waitFor: /Start from a starter game, or an empty project/, send: "\r" },
			{ waitFor: /folders be laid out/, send: "\r" },
			{ waitFor: /use the recommended setup/, send: "\u001b[C\r" },
			{ waitFor: /Which UI library/, send: "\u001b[B\r" },
			{ waitFor: /client state/, send: "\r" },
			{ waitFor: /save player data/, send: "\r" },
			{ waitFor: /for components/, send: "\r" },
			{ waitFor: /use Asphalt/, send: "\r" },
			{ waitFor: /Which coding agents will you use/, send: "\r" },
		],
		{ cols: 160 },
	);
	assert.equal(status, 0, shown);
	assert.match(shown, /Asset uploads {2}None {2}or Asphalt/, "a partially managed game uploads from Studio");
	assert.doesNotMatch(shown, /initialize a Git repository/, "--no-git answers that");
	const record = recordOf(path.join(cwd, "coin-rush"));
	assert.deepEqual(
		[record.addOns.ui, record.addOns.state, record.addOns.data, record.addOns.assets],
		["vide", "charm", "lapis", "none"],
	);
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
	assert.doesNotMatch(shown, /one place, or several|recommended setup|Which UI library/);
	const record = recordOf(path.join(cwd, "coin-rush"));
	assert.equal(record.start, "empty");
	assert.equal(record.addOns, undefined);
	assert.ok(fs.existsSync(path.join(cwd, "coin-rush/default.project.json")));
});

test("flags for a starter's libraries imply the starter: the start question is skipped", {
	skip: !hasScript,
}, async () => {
	const cwd = tempDir();
	const { shown, status } = await atTerminal(cwd, "coin-rush --language luau --ui vide --no-install --no-git", [
		{ waitFor: /one place, or several/, send: "\r" },
		{ waitFor: /folders be laid out/, send: "\r" },
		{ waitFor: /map live in files in git/, send: "\r" },
		{ waitFor: /use the recommended setup/, send: "\r" },
		{ waitFor: /Which coding agents will you use/, send: "\r" },
	]);
	assert.equal(status, 0, shown);
	assert.doesNotMatch(shown, /Start from a starter game, or an empty project/);
	assert.equal(recordOf(path.join(cwd, "coin-rush")).start, "starter");
});

test("refuses flags that can't go together at the prompt, before asking a question with no choice", {
	skip: !hasScript,
}, async () => {
	const cwd = tempDir();
	const withFolder = await atTerminal(cwd, "z/g --ui vide --state reflex --no-install --no-git", []);
	assert.equal(withFolder.status, 1);
	assert.match(withFolder.shown, /Reflex has no Vide binding/);
	assert.doesNotMatch(withFolder.shown, /TypeError|Luau or TypeScript/);
	const { shown } = await atTerminal(cwd, "--ui vide --state reflex --no-install --no-git", [
		{ waitFor: here, send: NO },
		{ waitFor: called, send: "g2\r" },
		{ waitFor: /Luau or TypeScript/, send: "\r" },
	]);
	assert.match(shown, /Reflex has no Vide binding/);
	assert.doesNotMatch(shown, /TypeError|one place, or several/);
});

test("--help gives each add-on flag its values and each language's default", () => {
	const help = spawnSync("node", [CLI, "--help"], { encoding: "utf8" }).stdout.replace(/\s+/g, " ");
	assert.match(
		help,
		/--components <library> components: Luau: observers \(default\), jecs, none; TypeScript: flamework \(default\), jecs, none/,
	);
	assert.match(help, /--assets <tool> asset uploads: asphalt \(default with --managed full\), none \(default\)/);
	assert.match(help, /--language <language> the game's language/);
});
