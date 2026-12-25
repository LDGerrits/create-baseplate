import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spawnSync } from "./spawn.ts";
import { importsOf, onlyImports, passesOf, specWork } from "./unchanged.ts";

const TYPESCRIPT = path.join(import.meta.dirname, "../packages/starter/node_modules/typescript");

function inGame(
	files: Record<string, string>,
	work: (root: string, write: (file: string, text: string) => void) => void,
) {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unchanged-")));
	// Inside a commit hook they point at the outer repository.
	const saved = Object.entries(process.env).filter(([key]) => key.startsWith("GIT_"));
	for (const [key] of saved) delete process.env[key];
	const write = (file: string, text: string) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text);
	};
	try {
		write("package.json", "{}");
		write("tsconfig.json", '{ "compilerOptions": { "moduleResolution": "Node", "noLib": true }, "include": ["src"] }');
		for (const [file, text] of Object.entries(files)) write(file, text);
		fs.mkdirSync(path.join(root, "node_modules"));
		fs.symlinkSync(TYPESCRIPT, path.join(root, "node_modules", "typescript"), "junction");
		work(root, write);
	} finally {
		Object.assign(process.env, Object.fromEntries(saved));
		fs.rmSync(root, { recursive: true, force: true });
	}
}

const CHAIN = {
	"src/a.ts": 'import { b } from "./b";\nexport const a = b;',
	"src/b.ts": 'export { c as b } from "./deep";',
	"src/deep/index.ts": 'type Late = import("../late").Late;\nexport const c = 1 as Late;',
	"src/late.ts": "export type Late = number;",
	"src/alone.ts": "export const alone = 1;",
};

test("a file's id changes with what it imports, however far, and with nothing else", () => {
	inGame(CHAIN, (root, write) => {
		const ids = () => {
			const imports = importsOf(root);
			assert.ok(imports);
			return { a: imports.idOf("src/a.ts"), alone: imports.idOf("src/alone.ts"), globals: imports.globals };
		};
		const before = ids();
		write("src/late.ts", "export type Late = string;");
		const after = ids();
		assert.notEqual(after.a, before.a);
		assert.equal(after.alone, before.alone);
		assert.equal(after.globals, before.globals);
		// A file that now comes first where an import looks.
		write("src/late.ts", CHAIN["src/late.ts"]);
		assert.equal(ids().a, before.a);
		write("src/deep.ts", "export const c = true;");
		assert.notEqual(ids().a, before.a);
	});
});

test("an import that finds nothing yet is another id once it does", () => {
	inGame({ "src/a.ts": 'import { b } from "./b";\nexport const a = b;' }, (root, write) => {
		const before = importsOf(root)?.idOf("src/a.ts");
		write("src/b.ts", "export const b = 1;");
		assert.notEqual(importsOf(root)?.idOf("src/a.ts"), before);
	});
});

test("what declares something for every file is among the globals, with what it imports", () => {
	const files = {
		...CHAIN,
		"src/world.d.ts": "/* export */\ndeclare const map: string;",
		"src/more.ts": 'import type { Late } from "./late";\ndeclare global { interface Player { late: Late } }',
	};
	inGame(files, (root, write) => {
		const seen = new Set([importsOf(root)?.globals]);
		write("src/world.d.ts", "/* export */\ndeclare const map: number;");
		seen.add(importsOf(root)?.globals);
		write("src/late.ts", "export type Late = string;");
		seen.add(importsOf(root)?.globals);
		assert.equal(seen.size, 3);
		write("src/alone.ts", "export const alone = 2;");
		seen.add(importsOf(root)?.globals);
		assert.equal(seen.size, 3);
	});
});

test("a file written after it was read is known", () => {
	inGame(CHAIN, (root, write) => {
		const imports = importsOf(root);
		imports?.idOf("src/a.ts");
		assert.deepEqual([...(imports?.changed() ?? ["none"])], []);
		write("src/late.ts", "export type Late = string;");
		assert.deepEqual([...(imports?.changed() ?? [])], ["src/late.ts"]);
	});
});

test("a game of several places, or without TypeScript, says nothing of its imports", () => {
	inGame(CHAIN, (root) => {
		fs.mkdirSync(path.join(root, "projects"));
		assert.equal(importsOf(root), undefined);
		fs.rmSync(path.join(root, "projects"), { recursive: true });
		fs.rmSync(path.join(root, "node_modules"), { recursive: true });
		assert.equal(importsOf(root), undefined);
	});
});

test("passes are kept between runs, for every worktree, and the oldest go when there are too many", () => {
	inGame({}, (root) => {
		assert.equal(passesOf(root, "lint").has("a"), false);
		passesOf(root, "lint").add(["a"]);
		assert.equal(passesOf(root, "lint").has("a"), false, "kept outside git");
		const git = (...args: string[]) => {
			const named = ["-c", "user.name=a", "-c", "user.email=a", ...args];
			const run = spawnSync("git", named, { cwd: root, encoding: "utf8" });
			assert.equal(run.status, 0, run.stderr);
		};
		git("init", "-q");
		passesOf(root, "lint").add(["a", "b"]);
		assert.equal(passesOf(root, "lint").has("b"), true);
		assert.equal(passesOf(root, "ui").has("b"), false);
		git("commit", "-q", "--allow-empty", "-m", "one", "--no-verify");
		git("worktree", "add", "-q", path.join(root, "other"));
		assert.equal(passesOf(path.join(root, "other"), "lint").has("b"), true);
		const ids = Array.from({ length: 100 }, (_, at) => `id-${at}`);
		const few = passesOf(root, "lint", 200);
		for (const id of ids) few.add([id]);
		const after = passesOf(root, "lint");
		const kept = ids.filter((id) => after.has(id));
		assert.ok(kept.length < 40 && kept.at(-1) === "id-99", `${kept.length} kept`);
	});
});

test("a compiled module that finds other modules by itself is told from one that only imports", () => {
	const module = (line: string) => `-- Compiled with a require
local TS = require(game:GetService("ReplicatedStorage"):WaitForChild("rbxts_include"):WaitForChild("RuntimeLib"))
local React = TS.import(script, game:GetService("ReplicatedStorage"), "rbxts_include", "node_modules", "react")
local rem = TS.import(script, script.Parent.Parent, "ui", "rem").rem
${line}
return { rem = rem }`;
	assert.equal(onlyImports(module('local name = "shared/script"')), true);
	for (const line of [
		"local other = require(game.ReplicatedStorage.Other)",
		'local beside = script.Parent:FindFirstChild("other")',
		'Flamework._addPaths({ "StarterPlayer" })',
		"_G.other()",
	])
		assert.equal(onlyImports(module(line)), false, line);
});

test("what specs cost is kept for every worktree, and stays the same through small changes", () => {
	inGame({}, (root) => {
		spawnSync("git", ["init", "-q"], { cwd: root });
		assert.equal(specWork(root).of.size, 0);
		specWork(root).keep(
			new Map([
				["a", 1],
				["b", 2],
			]),
		);
		specWork(root).keep(
			new Map([
				["a", 1.1],
				["b", 3],
			]),
		);
		assert.deepEqual(
			[...specWork(root).of],
			[
				["a", 1],
				["b", 3],
			],
		);
		fs.writeFileSync(path.join(root, ".git/baseplate-passed/spec-work.json"), "{");
		assert.equal(specWork(root).of.size, 0);
	});
	inGame({}, (root) => {
		specWork(root).keep(new Map([["a", 1]]));
		assert.equal(specWork(root).of.size, 0, "outside git");
	});
});
