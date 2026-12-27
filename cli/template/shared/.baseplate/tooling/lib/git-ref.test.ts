import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gameRoot } from "./game.ts";
import { commitOf, compiledCommit, holds } from "./git-ref.ts";
import { gitEnv } from "./spawn.ts";

const PACKAGES = path.join(gameRoot(import.meta.dirname), "node_modules");
const skip = !fs.existsSync(path.join(PACKAGES, "@rbxts", "compiler-types")) && "no roblox-ts";

function git(cwd: string, ...args: string[]) {
	const run = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t", "-c", "commit.gpgsign=false", ...args], {
		cwd,
		encoding: "utf8",
		env: gitEnv(),
	});
	assert.equal(run.status, 0, run.stderr);
	return run.stdout.trim();
}

test("a ref holds its own code compiled, and the files on disk stay as they are", { skip }, (t) => {
	const repository = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "git-ref-")));
	t.after(() => fs.rmSync(repository, { recursive: true, force: true }));
	// A game needn't be at the top of its repository.
	const root = path.join(repository, "game");
	const write = (file: string, text: string) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), text);
	};
	const compilerOptions = {
		...{ allowSyntheticDefaultImports: true, module: "commonjs", moduleResolution: "Node", noLib: true, strict: true },
		...{ target: "ESNext", moduleDetection: "force", downlevelIteration: true, forceConsistentCasingInFileNames: true },
		...{ typeRoots: ["node_modules/@rbxts"], types: ["compiler-types", "types"], rootDir: "src", outDir: "out" },
	};
	write("tsconfig.json", JSON.stringify({ compilerOptions, include: ["src"] }));
	write("package.json", "{}");
	const modules = { $className: "Folder", "@rbxts": { $path: "node_modules/@rbxts" } };
	const mounts = { include: { $path: "include", node_modules: modules }, shared: { $path: "out/shared" } };
	const tree = { $className: "DataModel", ReplicatedStorage: mounts };
	write("default.project.json", JSON.stringify({ name: "game", tree }));
	write(".gitignore", "/out\n/include\n/node_modules\n");
	fs.symlinkSync(PACKAGES, path.join(root, "node_modules"), "junction");
	write("src/shared/price.ts", "export const PRICE = 10;\n");
	git(repository, "init", "--quiet");
	// A stand-in for Git LFS where a file can't be downloaded.
	write(".gitattributes", "*.fbx filter=lfs\n");
	write("art/rock.fbx", "pointer\n");
	for (const [name, value] of Object.entries({ clean: "cat", smudge: "exit 1", required: "true" }))
		git(repository, "config", `filter.lfs.${name}`, value);
	git(repository, "add", "--all");
	git(repository, "commit", "--quiet", "--message", "first");
	write("src/shared/price.ts", "export const PRICE = 25;\n");
	write("src/shared/added.ts", "export const ADDED = true;\n");
	write("out/shared/price.luau", "-- today's\n");

	const place = { dir: ".", tsconfig: "tsconfig.json" };
	const before = compiledCommit(root, "HEAD", place);
	assert.match(git(root, "show", `${before}:./out/shared/price.luau`), /PRICE = 10/);
	assert.equal(holds(root, before, "out/shared/price.luau"), true);
	assert.equal(holds(root, before, "out/shared/added.luau"), false);
	assert.equal(compiledCommit(root, "HEAD", place), before, "the same source is the same commit");
	assert.equal(fs.readFileSync(path.join(root, "out/shared/price.luau"), "utf8"), "-- today's\n");
	assert.deepEqual(git(root, "status", "--short").split("\n"), ["M src/shared/price.ts", "?? src/shared/added.ts"]);
	assert.equal(git(root, "log", "--oneline", "--all").split("\n").length, 1, "no branch has it");
	assert.ok(fs.existsSync(path.join(PACKAGES, "@rbxts", "compiler-types")), "the packages are still there");

	git(repository, "add", "--all");
	write("src/shared/price.ts", 'export const PRICE: number = "broken";\n');
	git(repository, "commit", "--quiet", "--all", "--message", "broken");
	assert.throws(() => compiledCommit(root, "HEAD", place), /doesn't compile as it was at HEAD:[\s\S]*price\.ts/);
	assert.throws(() => commitOf(root, "nowhere"), /git knows no commit nowhere/);
});
