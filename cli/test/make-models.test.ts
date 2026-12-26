import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { boxOf, problemsOf, readGlb } from "../template/shared/.baseplate/tooling/lib/glb.ts";
import { needGames, tempDir, test } from "./helpers.ts";

const TEMPLATE = path.resolve(import.meta.dirname, "../template");
const MODELS = ".baseplate/tooling/models";

test("the make-models skill's example builds into a model Roblox would take", () => {
	needGames();
	const dir = tempDir();
	for (const from of ["typescript/base", "shared"]) {
		for (const file of fs.readdirSync(path.join(TEMPLATE, from, MODELS), { withFileTypes: true })) {
			if (file.isFile()) fs.copyFileSync(path.join(TEMPLATE, from, MODELS, file.name), path.join(dir, file.name));
		}
	}
	const skill = fs.readFileSync(path.join(TEMPLATE, "shared/.agents/skills/make-models/SKILL.md"), "utf8");
	const script = path.join(dir, "chest.mjs");
	fs.writeFileSync(script, /```js\n(.*?)```/s.exec(skill)?.[1] ?? "");
	const run = (command: string, ...args: string[]) => {
		const ran = spawnSync(command, args, { cwd: dir, encoding: "utf8", shell: process.platform === "win32" });
		assert.equal(ran.status, 0, `${ran.stdout}${ran.stderr}`);
	};
	run("pnpm", "install", "--frozen-lockfile");
	run("node", "build.mjs", script, "chest.glb");

	const model = readGlb(fs.readFileSync(path.join(dir, "chest.glb")));
	assert.deepEqual(
		model.meshes.map(({ name }) => name),
		["Body", "Lid"],
	);
	assert.deepEqual(problemsOf(model), []);
	assert.ok(Math.abs(boxOf(model.meshes).low[1]) < 0.01, "it stands on the ground");
	assert.ok(model.meshes.every(({ colors }) => colors !== undefined));
});
