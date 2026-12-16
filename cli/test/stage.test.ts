import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { intoFolder } from "../src/domain/game/stage.ts";
import { needGames, tempDir, test } from "./helpers.ts";

const names = (dir: string) => fs.readdirSync(dir).sort();

test("a build that throws leaves a new folder uncreated and no staging folder beside it", () => {
	const parent = tempDir();
	const dir = path.join(parent, "game");
	assert.throws(
		() =>
			intoFolder(dir, (staging) => {
				fs.writeFileSync(path.join(staging, "half.txt"), "x");
				throw new Error("render failed");
			}),
		/render failed/,
	);
	assert.deepEqual(names(parent), []);
});

test("a build that throws leaves an existing folder as it was, so a rerun isn't refused", () => {
	const dir = tempDir();
	fs.mkdirSync(path.join(dir, ".git"));
	fs.writeFileSync(path.join(dir, "LICENSE"), "MIT");
	assert.throws(() =>
		intoFolder(dir, (staging) => {
			fs.writeFileSync(path.join(staging, "half.txt"), "x");
			throw new Error("render failed");
		}),
	);
	assert.deepEqual(names(dir), [".git", "LICENSE"]);
	const run = intoFolder(dir, (staging) => fs.writeFileSync(path.join(staging, "a.txt"), "a"));
	assert.deepEqual(run.replaced, []);
	assert.deepEqual(names(dir), [".git", "LICENSE", "a.txt"]);
});

const commitAll = (dir: string) => {
	const git = (...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
	git("init", "--quiet");
	git("add", "--all");
	git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--message", "Initial commit");
};

test("moves what was built into the folder, replaces the committed README, and names what it replaced", () => {
	const dir = tempDir();
	fs.writeFileSync(path.join(dir, "README.md"), "old");
	commitAll(dir);
	const run = intoFolder(dir, (staging) => {
		fs.mkdirSync(path.join(staging, "src"));
		fs.writeFileSync(path.join(staging, "src", "main.luau"), "m");
		fs.writeFileSync(path.join(staging, "README.md"), "new");
		return "built";
	});
	assert.equal(run.built, "built");
	assert.deepEqual(run.replaced, ["README.md"]);
	assert.equal(fs.readFileSync(path.join(dir, "README.md"), "utf8"), "new");
	assert.deepEqual(names(dir), [".git", "README.md", "src"]);
	assert.equal(fs.readFileSync(path.join(dir, "src", "main.luau"), "utf8"), "m");
	assert.deepEqual(
		names(path.dirname(dir)).filter((name) => name.includes("baseplate-staging")),
		[],
	);
});

test("refuses a folder with other files in it before building anything", () => {
	const dir = tempDir();
	fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
	let built = false;
	assert.throws(() => intoFolder(dir, () => (built = true)), /already has files in it \(notes\.txt\)/);
	assert.equal(built, false);
});

test("refuses to replace a README or .gitignore git doesn't have as it is, which would lose it", () => {
	const dir = tempDir();
	fs.writeFileSync(path.join(dir, "README.md"), "mine");
	assert.throws(() => intoFolder(dir, () => undefined), /README\.md.*commit it/);
	commitAll(dir);
	fs.writeFileSync(path.join(dir, "README.md"), "changed since");
	fs.writeFileSync(path.join(dir, ".gitignore"), "new\n");
	assert.throws(() => intoFolder(dir, () => undefined), /\(\.gitignore, README\.md\)/);
	assert.equal(fs.readFileSync(path.join(dir, "README.md"), "utf8"), "changed since");
});

test("a render that fails after writing files leaves the folder empty, and the same command works again", async () => {
	needGames();
	const { renderGame } = await import("../src/domain/game/render.ts");
	const dir = path.join(tempDir(), "game");
	const spec = { name: "game", language: "luau", start: "empty", choices: {}, version: "0.0.0" } as const;
	assert.throws(() =>
		intoFolder(dir, (staging) =>
			renderGame(staging, { ...spec, agents: undefined as never }, { keepToolingTests: false }),
		),
	);
	assert.ok(!fs.existsSync(dir));
	intoFolder(dir, (staging) => renderGame(staging, { ...spec, agents: [] }, { keepToolingTests: false }));
	assert.ok(fs.existsSync(path.join(dir, "default.project.json")));
});
