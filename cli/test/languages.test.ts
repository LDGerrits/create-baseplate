import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { create, recordOf, tasksOf, tempDir } from "./helpers.ts";

for (const language of ["typescript", "luau"]) {
	test(`${language}: a partially managed game has no world or publishing, and its edit-world skill builds in the user's Studio`, () => {
		const cwd = tempDir();
		const run = create(
			cwd,
			"my-game",
			"--no-git",
			"--language",
			language,
			"--managed",
			"partial",
			"--components",
			"jecs",
		);
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
		const exists = (file: string) => fs.existsSync(path.join(dir, file));
		assert.equal(recordOf(dir).addOns.managed, "partial");

		for (const gone of [
			"world",
			".baseplate/tooling/scripts/publish.ts",
			".baseplate/tooling/scripts/publish.test.ts",
			".baseplate/tooling/scripts/world-types.ts",
			".baseplate/tooling/scripts/world-session.ts",
			".baseplate/tooling/scripts/world-scan.luau",
			".github/workflows/publish.yml",
			".claude/rules/edit-world.md",
		]) {
			assert.ok(!exists(gone), `${gone} is gone`);
		}
		const mise = tasksOf(dir);
		assert.doesNotMatch(mise, /\[(tasks\.)?(sync|publish|"publish:build")\]|ROJO_SYNCBACK_DEBUG|syncback/);
		assert.match(mise, /scripts\/dev\.ts/);
		assert.doesNotMatch(read(".env.example"), /ROBLOX_PUBLISH/);
		assert.match(read(".env.example"), /ROBLOX_OPEN_CLOUD_API_KEY/, "the engine tests keep their key");
		// The guard words itself for the game's settings, which the record says is partial.
		const guard = spawnSync("node", [path.join(dir, ".baseplate/tooling/hooks/guard.ts"), "claude"], {
			cwd: dir,
			input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "rojo upload --asset_id 1" }, cwd: dir }),
			encoding: "utf8",
		});
		assert.match(guard.stdout, /Only a person publishes, from Studio/, "uploading stays blocked");
		assert.doesNotMatch(guard.stdout, /mise run publish/);

		const agents = read("AGENTS.md");
		assert.match(agents, /## World and Studio\n\nStudio owns this game's place and its world/);
		assert.match(agents, /WaitForChild/);
		assert.match(agents, /edit-world skill, which builds in the user's Studio/);
		assert.doesNotMatch(agents, /`mise run publish`|world\.d\.ts|Spinner\.model\.json/);
		const editWorld = read(".agents/skills/edit-world/SKILL.md");
		assert.match(editWorld, /in the user's place in Studio/);
		assert.doesNotMatch(editWorld, /world\/|syncback|mise run sync/);
		assert.match(read(".agents/skills/release/SKILL.md"), /published from Studio/);
		assert.doesNotMatch(read(".agents/skills/drive-studio/SKILL.md"), /--syncback/);
		if (language === "luau") assert.match(read("tests/e2e/spinner.luau"), /Instance\.new\("Part"\)/);
	});

	test(`${language}: a fully managed game keeps its world, publishing and edit-world skill`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--managed", "full", "--components", "jecs");
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		for (const kept of [
			"world/default.project.json",
			language === "luau" ? "world/Workspace/Spinner.rbxm" : "world/Workspace/CoinPickup.rbxm",
			"world/Workspace/Baseplate.rbxm",
			".baseplate/tooling/scripts/rbx-merge.ts",
			".baseplate/tooling/scripts/publish.ts",
			".github/workflows/publish.yml",
			".agents/skills/edit-world/SKILL.md",
		]) {
			assert.ok(fs.existsSync(path.join(dir, kept)), `${kept} is kept`);
		}
		const mise = tasksOf(dir);
		assert.match(mise, /^\[sync\]$/m);
		assert.match(mise, /"github:kennethloeffler\/rbx-merge" = "/);
		assert.doesNotMatch(mise, /ROJO_SYNCBACK_DEBUG/, "syncback writes Rojo's own file types");
		assert.ok(!fs.readdirSync(path.join(dir, "world/Workspace")).some((file) => file.endsWith(".model.json")));
		assert.match(fs.readFileSync(path.join(dir, ".gitattributes"), "utf8"), /^\*\.rbxm binary$/m);
	});

	test(`${language}: a partially managed multi-place game has no world in any place`, () => {
		const cwd = tempDir();
		const run = create(
			cwd,
			"my-game",
			"--no-git",
			"--language",
			language,
			"--managed",
			"partial",
			"--places",
			"multi",
			"--components",
			"jecs",
			"--assets",
			"asphalt",
		);
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		for (const place of ["lobby", "game"]) {
			assert.ok(!fs.existsSync(path.join(dir, "projects", place, "world")), `${place} has no world`);
			assert.ok(fs.existsSync(path.join(dir, "projects", place, "rbx-forge.config.ts")));
		}
		const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
		assert.doesNotMatch(read("AGENTS.md"), /world\/(Workspace|Lighting|default)|mise run sync|world\.d\.ts/);
		assert.doesNotMatch(read("README.md"), /mise run sync/);
		assert.doesNotMatch(read(".gitignore"), /world/);
		assert.match(read(".agents/skills/release/SKILL.md"), /^# .+\n\n> This game has several places/m);
	});
}

for (const [label, args] of [
	[
		"a roblox-ts game",
		["--language", "typescript", "--layout", "rogen", "--data", "lapis", "--components", "jecs", "--assets", "asphalt"],
	],
	[
		"a multi-place roblox-ts game",
		[
			"--language",
			"typescript",
			"--places",
			"multi",
			"--data",
			"profilestore",
			"--components",
			"flamework",
			"--assets",
			"asphalt",
		],
	],
	[
		"a Luau game",
		["--language", "luau", "--layout", "rogen", "--data", "lapis", "--components", "jecs", "--assets", "asphalt"],
	],
	[
		"a multi-place Luau game",
		["--language", "luau", "--places", "multi", "--data", "profilestore", "--assets", "asphalt"],
	],
] as const) {
	test(`keeps every file of ${label} inside the layers`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", ...args);
		assert.equal(run.status, 0, run.stderr);
		const dir = path.join(cwd, "my-game");
		const script = `
			import fs from "node:fs";
			import path from "node:path";
			import { structureErrors } from "./.baseplate/tooling/scripts/layers.ts";
			const multi = fs.existsSync("projects");
			const roots = multi
				? ["projects/common/src", ...fs.readdirSync("projects").filter((p) => fs.existsSync("projects/" + p + "/src")).map((p) => "projects/" + p + "/src")]
				: ["src"];
			const files = (dir) => !fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.posix.join(dir, e.name)) : /\\.(tsx?|luau?)$/.test(e.name) && !e.name.endsWith(".d.ts") ? [path.posix.join(dir, e.name)] : []);
			console.log(JSON.stringify(structureErrors(roots.flatMap(files), [...new Set(roots)])));
		`;
		const check = spawnSync("node", ["--input-type=module", "-e", script], { cwd: dir, encoding: "utf8" });
		assert.equal(check.status, 0, check.stderr);
		assert.deepEqual(JSON.parse(check.stdout), []);
		for (const layer of ["Where code goes"])
			assert.match(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), new RegExp(`## ${layer}`));
		assert.match(
			fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"),
			/`app`, then `features`, then `game`, then `platform`|app`, then `features`/,
		);
	});
}
