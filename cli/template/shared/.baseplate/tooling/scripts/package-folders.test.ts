import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("makes the folders Rojo stops without, and none the project file calls optional", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "package-folders-"));
	try {
		const files = {
			"mise.toml": "",
			".baseplate/project.json": JSON.stringify({ language: "typescript" }),
			"tsconfig.json": '{ "compilerOptions": { "rootDir": "code", "outDir": "out" } }',
			"default.project.json": JSON.stringify({
				tree: {
					ReplicatedStorage: {
						Shared: { $path: "out/shared" },
						shop: { $path: { optional: "out/shop/shared" } },
						rbxts_include: { $path: "include", node_modules: { "@rbxts": { $path: "node_modules/@rbxts" } } },
					},
				},
			}),
		};
		for (const [file, text] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			fs.writeFileSync(path.join(root, file), text);
		}
		const ran = spawnSync(process.execPath, [path.join(import.meta.dirname, "package-folders.ts")], {
			cwd: root,
			encoding: "utf8",
		});
		assert.equal(ran.status, 0, ran.stderr);
		const made = ["out/shared", "code/shared", "include/.luaurc", "out/shop", "code/shop", "node_modules"];
		assert.deepEqual(
			made.filter((at) => fs.existsSync(path.join(root, at))),
			["out/shared", "code/shared", "include/.luaurc"],
		);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test("a game's generator runs first, or the folders it no longer mounts would come back", () => {
	const tasks = fs.readFileSync(path.join(import.meta.dirname, "../tasks.toml"), "utf8");
	const generate = /^\[generate\][\s\S]*?^\]/m.exec(tasks)?.[0] ?? "";
	assert.match(generate, /generate:before[\s\S]*package-folders\.ts[\s\S]*game-project\.ts/);
	assert.equal(tasks.split("package-folders.ts").length, 2, "nothing else runs it");
});
