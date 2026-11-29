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
	"TextChatService",
	"Workspace",
];

/** The folders and project files the world's tree names, which Rojo needs to find on disk. */
function pathsOf(node: unknown): string[] {
	if (typeof node !== "object" || node === null) return [];
	return Object.entries(node).flatMap(([key, value]) => (key === "$path" ? [String(value)] : pathsOf(value)));
}

/** The children of a node a project file names, not its settings. */
const childrenOf = (node: object) => Object.keys(node).filter((key) => !key.startsWith("$"));

function checkWorld(world: string, place?: string) {
	const project = JSON.parse(fs.readFileSync(path.join(world, "default.project.json"), "utf8"));
	const services = childrenOf(project.tree);
	// A place of a multi-place game leaves MaterialService to the shared world.
	assert.deepEqual(services.sort(), place === undefined ? MAPPED : MAPPED.filter((name) => name !== "MaterialService"));
	assert.deepEqual(childrenOf(project.tree.ReplicatedStorage), ["Assets"]);
	if (place !== undefined) {
		const folder = place.charAt(0).toUpperCase() + place.slice(1);
		assert.deepEqual(project.tree.ReplicatedStorage.Assets[folder], { $path: `ReplicatedStorage/Assets/${folder}` });
		assert.deepEqual(project.tree.ServerStorage, { [folder]: { $path: `ServerStorage/${folder}` } });
	}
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
	// What Studio's Baseplate template sets, so that a first sync of an untouched game changes nothing.
	assert.deepEqual(project.tree.StarterPlayer.$properties, {
		AvatarJointUpgrade: "Enabled",
		CameraMaxZoomDistance: 128,
		CharacterBreakJointsOnDeath: false,
		CharacterUseJumpPower: false,
		UseImprovedCharacterEvents: { Enum: 0 },
	});
	// The place has StarterPlayerScripts before Rojo serves the code into it.
	assert.deepEqual(project.tree.StarterPlayer.StarterPlayerScripts, { $className: "StarterPlayerScripts" });
	assert.equal(project.tree.TextChatService.$properties.ChatVersion, "TextChatService");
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
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--managed", "full");
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		checkWorld(path.join(dir, "world"));
		checkForge(fs.readFileSync(path.join(dir, "rbx-forge.config.ts"), "utf8"), ".baseplate/tooling/scripts/");
		for (const file of ["world-session.ts", "world-scan.luau"]) {
			assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/scripts", file)), file);
		}
		const agents = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
		assert.match(agents, /`ReplicatedStorage\.Assets`/);
		assert.match(agents, /StreamingEnabled/);
	});

	test(`${language}: every place of a multi-place game has the same world and guards`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--places", "multi", "--managed", "full");
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		for (const place of ["lobby", "game"]) {
			checkWorld(path.join(dir, "projects", place, "world"), place);
			const config = fs.readFileSync(path.join(dir, "projects", place, "rbx-forge.config.ts"), "utf8");
			checkForge(config, "../../.baseplate/tooling/scripts/");
			assert.equal(
				config.match(/projectPath: "world\.project\.json"/g)?.length,
				2,
				"forge opens and syncs the joined world",
			);
			assert.match(config, /"biome check --write world \.\.\/common\/world"/);
		}
		assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/scripts", "world-session.ts")));
	});

	test(`${language}: a multi-place game has a world its places share`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--places", "multi", "--managed", "full");
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		const shared = path.join(dir, "projects", "common", "world");
		const project = JSON.parse(fs.readFileSync(path.join(shared, "default.project.json"), "utf8"));
		assert.deepEqual(childrenOf(project.tree).sort(), ["MaterialService", "ReplicatedStorage", "ServerStorage"]);
		assert.deepEqual(project.tree.ReplicatedStorage.Assets, { $path: "ReplicatedStorage/Assets" });
		for (const file of pathsOf(project.tree))
			assert.ok(fs.existsSync(path.join(shared, file)), `shared world: ${file} exists`);
		assert.ok(!fs.existsSync(path.join(dir, "world")), "the template's world moved into the places");
		for (const place of ["lobby", "game"]) {
			assert.ok(
				!fs.existsSync(path.join(dir, "projects", place, "world", "MaterialService")),
				`${place} leaves MaterialService to the shared world`,
			);
		}
		const agents = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
		assert.match(agents, /`projects\/common\/world\/`: the world every place shares/);
		const skill = fs.readFileSync(path.join(dir, ".agents", "skills", "edit-world", "SKILL.md"), "utf8");
		assert.match(skill, /the shared `projects\/common\/world\/`/);
		assert.match(fs.readFileSync(path.join(dir, "README.md"), "utf8"), /common\/world\/ +the world every place shares/);
		assert.match(
			fs.readFileSync(path.join(dir, ".gitignore"), "utf8"),
			/\*\.project\.json\n[\s\S]*!\/projects\/\*\/world\/\*\*\/\*\.project\.json/,
		);
	});

	test(`${language}: a partially managed multi-place game has no shared world either`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--places", "multi", "--managed", "partial");
		assert.equal(run.status, 0, run.stderr);
		assert.ok(!fs.existsSync(path.join(cwd, "my-game", "projects", "common", "world")));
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
