import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { create, tempDir } from "./helpers.ts";

const MAPPED = [
	"Lighting",
	"MaterialService",
	"ReplicatedStorage",
	"ServerStorage",
	"SoundService",
	"StarterGui",
	"StarterPack",
	"StarterPlayer",
	"Teams",
	"Workspace",
];

/** The folders and project files the world's tree names, which Rojo needs to find on disk. */
function pathsOf(node: unknown): string[] {
	if (typeof node !== "object" || node === null) return [];
	return Object.entries(node).flatMap(([key, value]) => (key === "$path" ? [String(value)] : pathsOf(value)));
}

function checkWorld(world: string) {
	const project = JSON.parse(fs.readFileSync(path.join(world, "default.project.json"), "utf8"));
	const services = Object.keys(project.tree).filter((key) => !key.startsWith("$"));
	assert.deepEqual(services.sort(), MAPPED);
	assert.deepEqual(
		Object.keys(project.tree.ReplicatedStorage).filter((key) => !key.startsWith("$")),
		["Assets"],
	);
	for (const file of pathsOf(project.tree)) {
		assert.ok(fs.existsSync(path.join(world, file)), `${world}: ${file} exists`);
	}
	assert.deepEqual(project.syncbackRules.ignoreProperties.Instance, [
		"ExplorerIconContent",
		"ScriptGuid",
		"SerializedOverrides",
	]);
	assert.ok(project.syncbackRules.ignoreTrees.includes("StarterPlayer/StarterPlayerScripts"));
	const workspace = JSON.parse(fs.readFileSync(path.join(world, "workspace.project.json"), "utf8"));
	assert.equal(workspace.tree.$properties.StreamingEnabled, true);
	// What Studio adds to a new place, so that a first sync of an untouched game changes nothing.
	assert.deepEqual(project.tree.StarterPlayer.$properties, { UseImprovedCharacterEvents: { Enum: 0 } });
	assert.ok(fs.existsSync(path.join(world, "StarterPlayer", "StarterCharacterScripts.rbxm")));
}

function checkForge(config: string, scripts: string) {
	assert.match(config, new RegExp(`open: \\{ pre: \\["node ${scripts}world-session\\.ts open"\\] \\}`));
	assert.match(config, new RegExp(`pre: \\["node ${scripts}world-session\\.ts before-syncback"\\]`));
	assert.match(config, new RegExp(`"node ${scripts}world-session\\.ts synced",\\n\\t\\t\\t\\],`), "synced runs last");
	assert.doesNotMatch(config, /first sync back/);
}

for (const language of ["luau", "typescript"]) {
	test(`${language}: the world maps the usual content services, and forge guards the loop`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language);
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		checkWorld(path.join(dir, "world"));
		checkForge(fs.readFileSync(path.join(dir, "rbx-forge.config.ts"), "utf8"), "scripts/");
		for (const file of ["world-session.ts", "world-scan.luau"]) {
			assert.ok(fs.existsSync(path.join(dir, "scripts", file)), file);
		}
		const agents = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
		assert.match(agents, /`ReplicatedStorage\.Assets`/);
		assert.match(agents, /StreamingEnabled/);
	});

	test(`${language}: every place of a multi-place game has the same world and guards`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--places", "multi");
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		for (const place of ["lobby", "game"]) {
			checkWorld(path.join(dir, "projects", place, "world"));
			checkForge(fs.readFileSync(path.join(dir, "projects", place, "rbx-forge.config.ts"), "utf8"), "../../scripts/");
		}
		assert.ok(fs.existsSync(path.join(dir, "scripts", "world-session.ts")));
	});

	test(`${language}: a partially managed game has no world scripts and leaves streaming to the user's place`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--managed", "partial");
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		for (const gone of ["world-session.ts", "world-session.test.ts", "world-scan.luau"]) {
			assert.ok(!fs.existsSync(path.join(dir, "scripts", gone)), gone);
		}
		assert.doesNotMatch(fs.readFileSync(path.join(dir, "rbx-forge.config.ts"), "utf8"), /world-session/);
		assert.match(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), /the user's choice/);
	});
}
