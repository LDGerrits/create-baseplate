import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { miseToml } from "../src/domain/adopt/adopt.ts";
import { detectProject, eslintSetup, packageManagerOf } from "../src/domain/adopt/detect.ts";
import {
	extractPlace,
	missingServices,
	outsideScripts,
	placeTree,
	type Run,
	scriptsInModels,
	syncbackProblem,
} from "../src/domain/adopt/place.ts";
import { guardReason, isCompiled } from "../template/adopt/.agents/hooks/guard.ts";
import { parsePins, pinDrift } from "../template/adopt/.agents/scripts/tool-pins.ts";
import { CLI, create, GIT_IDENTITY, tempDir } from "./helpers.ts";

const TEMPLATE = path.join(import.meta.dirname, "..", "template");

/** An existing Rojo project, managed with Rokit, with StyLua and Selene configured. */
function rojoProject(files: Record<string, string | undefined> = {}): string {
	const dir = path.join(tempDir(), "old-game");
	const all: Record<string, string | undefined> = {
		"rokit.toml": '[tools]\nrojo = "rojo-rbx/rojo@7.4.4"\nselene = "Kampfkarren/selene@0.27.1" # lint\n',
		"default.project.json": JSON.stringify({
			name: "old-game",
			tree: {
				$className: "DataModel",
				ServerScriptService: { $path: "src" },
				ReplicatedStorage: { Packages: { $path: "Packages" } },
			},
		}),
		"stylua.toml": "",
		"selene.toml": 'std = "roblox"\n',
		"src/init.server.luau": 'print("hi")\n',
		"AGENTS.md": "# Our own notes\n",
		...files,
	};
	for (const [file, text] of Object.entries(all)) {
		if (text === undefined) continue;
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
}

const adopt = (dir: string, ...args: string[]) =>
	spawnSync("node", [CLI, "adopt", dir, "--json", "--no-install", ...args], {
		encoding: "utf8",
		env: { ...process.env, ...GIT_IDENTITY },
	});

test("reads Rokit's, Aftman's and Foreman's pins", () => {
	assert.deepEqual(
		parsePins('# tools\n[tools]\nrojo = "rojo-rbx/rojo@7.4.4"\n"stylua" = "JohnnyMorganz/StyLua@v2.0.2"\n').pins,
		[
			{ name: "rojo", repo: "rojo-rbx/rojo", version: "7.4.4" },
			{ name: "stylua", repo: "JohnnyMorganz/StyLua", version: "2.0.2" },
		],
	);
	assert.deepEqual(
		parsePins(
			'[tools]\nrojo = { source = "rojo-rbx/rojo", version = "=7.4.4" }\nwally = { github = "UpliftGames/wally", version = "^0.3.2" }\n[other]\nx = "a/b@1"\n',
		).pins,
		[
			{ name: "rojo", repo: "rojo-rbx/rojo", version: "7.4.4" },
			{ name: "wally", repo: "UpliftGames/wally", version: "0.3.2" },
		],
	);
	assert.deepEqual(
		parsePins(
			'[tools]\nfoo = { gitlab = "x/y", version = "1.0.0" }\nrojo = { source = "rojo-rbx/rojo", version = ">=7.0.0, <8" }\n',
		),
		{ pins: [], skipped: ["foo: not from GitHub", 'rojo: ">=7.0.0, <8" isn\'t one version'] },
		"a pin mise can't take is named, not dropped or copied through",
	);
});

test("pinDrift names a tool the two files pin differently, or mise.toml lacks", () => {
	const { pins } = parsePins(
		'[tools]\nrojo = "rojo-rbx/rojo@7.4.4"\nree = "Anime-Vanguards/roblox-engine-emulator@0.15.0"\n',
	);
	const mise =
		'[tools]\n"github:Rojo-Rbx/rojo" = "7.4.4"\n"github:Anime-Vanguards/roblox-engine-emulator" = { version = "0.15.0", bin = "ree" }\n';
	assert.deepEqual(pinDrift("rokit.toml", pins, mise), []);
	assert.match(
		pinDrift("rokit.toml", pins, mise.replace('"7.4.4"', '"7.5.0"')).join(),
		/rojo at 7\.4\.4, mise\.toml at 7\.5\.0/,
	);
	assert.match(pinDrift("rokit.toml", pins, "[tools]\n").join(), /which mise\.toml doesn't/);
});

test("detects a Roblox project by its files, and nothing in a folder without one", () => {
	assert.equal(detectProject(path.join(tempDir(), "missing")), undefined);
	const plain = tempDir();
	fs.writeFileSync(path.join(plain, "notes.txt"), "");
	assert.equal(detectProject(plain), undefined);

	const project = detectProject(rojoProject());
	assert.equal(project?.language, "luau");
	assert.equal(project?.projectFile, "default.project.json");
	assert.equal(project?.manager?.file, "rokit.toml");
	assert.deepEqual(project?.sources, ["src"], "Packages is Wally's, not the project's code");
	const files = rojoProject({
		"default.project.json": JSON.stringify({
			tree: { $className: "DataModel", ServerScriptService: { Main: { $path: "main.server.luau" } } },
		}),
		"main.server.luau": "",
	});
	assert.deepEqual(detectProject(files)?.sources, ["main.server.luau"], "a mapped Luau file is code too");
	assert.equal(project?.stylua, "stylua.toml");

	const ts = rojoProject({ "package.json": JSON.stringify({ devDependencies: { "roblox-ts": "3.0.0" } }) });
	assert.equal(detectProject(ts)?.language, "typescript");
});

test("mise.toml takes the manager's pins in the template's form, and adds what the check needs", () => {
	const project = detectProject(rojoProject());
	assert.ok(project);
	const mise = miseToml(project, fs.readFileSync(path.join(TEMPLATE, "luau", "base", "mise.toml"), "utf8"), "agents");
	assert.match(mise, /^"github:rojo-rbx\/rojo" = "7\.4\.4"$/m);
	assert.match(mise, /^"aqua:Kampfkarren\/selene" = "0\.27\.1"$/m, "selene from aqua, as the template has it");
	assert.match(
		mise,
		/^"github:JohnnyMorganz\/StyLua" = "[\d.]+"$/m,
		"StyLua, which the check needs and Rokit didn't pin",
	);
	assert.match(mise, /^node = /m);
	assert.match(
		mise,
		/"node .agents\/scripts\/check-pins.ts",\n\t"mise run --quiet build",\n\t"stylua --check src",\n\t"selene src",\n\t"node .agents\/scripts\/check-passed.ts",/,
	);
	assert.match(mise, /"node .agents\/scripts\/setup.ts"/);
	assert.doesNotMatch(miseToml(project, "", "tools"), /setup\.ts|check-passed/);
	const spaced = miseToml({ ...project, projectFile: "my game.project.json", sources: ["Server Code"] }, "", "tools");
	assert.match(spaced, /"rojo build \\"my game.project.json\\" --output build\/game.rbxl"/);
	assert.match(spaced, /"stylua --check \\"Server Code\\""/);
	const unlinted = miseToml({ ...project, sources: [] }, "", "tools");
	assert.doesNotMatch(
		unlinted,
		/stylua --check|selene |check the formatting/,
		"nothing to lint, and no claim it lints",
	);
});

test("adopt adds the agent setup beside the project's own files, and sync keeps it current", () => {
	const dir = rojoProject();
	const result = adopt(dir);
	assert.equal(result.status, 0, result.stderr);
	const out = JSON.parse(result.stdout) as { added: string[]; clashes: string[]; imported: string };
	assert.equal(out.imported, "rokit.toml");
	assert.match(
		(JSON.parse(result.stdout) as { check: string }).check,
		/^The check here does this: .*build the place.*\. Unlike a game create-baseplate makes, it doesn't type-check the Luau \(luau-lsp\), run tests or run on each commit/,
	);
	assert.match(
		fs.readFileSync(path.join(dir, "AGENTS.md.baseplate-new"), "utf8"),
		/`rojo`, `wally`|`rojo`, `stylua`|`rojo`, `selene`/,
	);
	assert.doesNotMatch(
		fs.readFileSync(path.join(dir, "AGENTS.md.baseplate-new"), "utf8"),
		/`rojo`, `rojo`/,
		"each tool once",
	);
	assert.deepEqual(out.clashes, ["AGENTS.md"]);
	assert.equal(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), "# Our own notes\n");
	assert.match(fs.readFileSync(path.join(dir, "AGENTS.md.baseplate-new"), "utf8"), /^# old-game\n/);
	for (const file of [
		"mise.toml",
		".agents/hooks/guard.ts",
		".agents/hooks/run",
		".claude/settings.json",
		".codex/hooks.json",
	]) {
		assert.ok(out.added.includes(file), file);
	}
	assert.ok((fs.statSync(path.join(dir, ".agents/hooks/run")).mode & 0o111) !== 0, "the hook runner stays executable");
	assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).baseplate, {
		version: JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")).version,
		language: "luau",
		adopted: "agents",
	});
	assert.match(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), /^\/build\/$/m);

	const sync = spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" });
	assert.equal(sync.status, 1, "the AGENTS.md clash is still unmerged");
	assert.match(sync.stdout, /AGENTS\.md\.baseplate-new isn't merged yet/);
	fs.rmSync(path.join(dir, "AGENTS.md.baseplate-new"));
	const merged = spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" });
	assert.equal(merged.status, 0, merged.stdout);
});

test("adopt names the project as package.json does, or names it there, so sync agrees", () => {
	const named = rojoProject({ "package.json": JSON.stringify({ name: "@studio/coin-rush" }) });
	fs.rmSync(path.join(named, "AGENTS.md"));
	assert.equal(adopt(named).status, 0);
	assert.match(fs.readFileSync(path.join(named, "AGENTS.md"), "utf8"), /^# @studio\/coin-rush\n/);
	assert.equal(spawnSync("node", [CLI, "sync", "--check"], { cwd: named, encoding: "utf8" }).status, 0);

	const unnamed = rojoProject({ "package.json": JSON.stringify({ private: true }) });
	assert.equal(adopt(unnamed).status, 0);
	assert.equal(JSON.parse(fs.readFileSync(path.join(unnamed, "package.json"), "utf8")).name, "old-game");
	fs.rmSync(path.join(unnamed, "AGENTS.md.baseplate-new"));
	assert.equal(spawnSync("node", [CLI, "sync", "--check"], { cwd: unnamed, encoding: "utf8" }).status, 0);
});

test("adopt writes nothing when package.json can't be read, and takes a project it gave the tools alone", () => {
	const broken = rojoProject({ "package.json": '{ "name": "x", }' });
	const refused = adopt(broken);
	assert.equal(refused.status, 1);
	assert.match(JSON.parse(refused.stdout).error, /package\.json can't be read/);
	assert.ok(!fs.existsSync(path.join(broken, "mise.toml")) && !fs.existsSync(path.join(broken, ".agents")));

	const dir = rojoProject();
	assert.equal(adopt(dir, "--tools-only").status, 0);
	const again = adopt(dir);
	assert.equal(again.status, 0, again.stdout);
	const out = JSON.parse(again.stdout) as { added: string[]; clashes: string[] };
	assert.ok(out.added.includes(".agents/hooks/guard.ts"));
	assert.deepEqual(out.clashes, ["AGENTS.md", "mise.toml"], "its own mise.toml gains the setup beside it, to merge");
	assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).baseplate.adopted, "agents");
});

test("adopt --tools-only adds mise and the pin check, and no agent files", () => {
	const dir = rojoProject();
	const result = adopt(dir, "--tools-only");
	assert.equal(result.status, 0, result.stderr);
	const { added } = JSON.parse(result.stdout) as { added: string[] };
	assert.deepEqual(added, [
		".agents/package.json",
		".agents/scripts/check-pins.ts",
		".agents/scripts/tool-pins.ts",
		"mise.toml",
	]);
	assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md.baseplate-new")));
	assert.doesNotMatch(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"), /tasks\.install/);
});

test("adopt refuses what it can't take yet, and create points an existing project to adopt", () => {
	const mise = rojoProject({ "mise.toml": "[tools]\n" });
	assert.match(JSON.parse(adopt(mise).stdout).error, /already has a mise\.toml/);
	assert.match(JSON.parse(adopt(tempDir()).stdout).error, /holds no Roblox project/);

	const place = path.join(tempDir(), "old");
	fs.mkdirSync(place);
	fs.writeFileSync(path.join(place, "a.rbxl"), "");
	fs.writeFileSync(path.join(place, "b.rbxl"), "");
	const places = JSON.parse(create(path.dirname(place), "old").stdout).error as string;
	assert.match(places, /holds a Roblox project\. It has several places \(a\.rbxl, b\.rbxl\)/);
	assert.doesNotMatch(places, /run create-baseplate adopt/, "no pointer to what adopt refuses");

	const existing = rojoProject();
	const created = create(path.dirname(existing), "old-game");
	assert.equal(created.status, 1);
	assert.match(
		JSON.parse(created.stdout).error,
		/already holds a Roblox project\. To add Baseplate to it, run create-baseplate adopt/,
	);
});

test("the adopt kit's guard stops publishing, code written in Studio and its live tools", () => {
	const reason = (payload: object) => guardReason(payload);
	assert.match(
		reason({ tool_name: "Bash", tool_input: { command: "rojo upload --asset_id 1" } }) ?? "",
		/Only a person publishes/,
	);
	assert.match(
		reason({
			tool_name: "mcp__Roblox_Studio__execute_luau",
			tool_input: { code: 'local s = Instance.new("Script")' },
		}) ?? "",
		/The code is in files/,
	);
	assert.match(reason({ tool_name: "mcp__Roblox_Studio__multi_edit", tool_input: {} }) ?? "", /The code is in files/);
	assert.match(reason({ tool_name: "mcp__Roblox_Studio__open_cloud_invoke", tool_input: {} }) ?? "", /Open Cloud/);
	assert.match(reason({ tool_name: "Read", tool_input: { file_path: ".env" } }) ?? "", /secret keys/);
	assert.match(
		reason({ tool_name: "Bash", tool_input: { command: "rokit add rojo-rbx/rojo" } }) ?? "",
		/pin a tool in mise\.toml/,
	);
	assert.equal(
		reason({ tool_name: "mcp__Roblox_Studio__execute_luau", tool_input: { code: "print(workspace:GetChildren())" } }),
		undefined,
	);
	assert.equal(reason({ tool_name: "Bash", tool_input: { command: "ls .env.example && mise run check" } }), undefined);
	const patch = (body: string) => ({ tool_name: "apply_patch", tool_input: { command: body } });
	assert.equal(
		reason(
			patch(
				"*** Begin Patch\n*** Update File: README.md\n-Run rojo upload to ship.\n+cp .env.example .env\n*** End Patch",
			),
		),
		undefined,
		"a patch's text is the file's, not a command",
	);
	assert.match(reason(patch("*** Begin Patch\n*** Add File: .env\n+KEY=1\n*** End Patch")) ?? "", /secret keys/);
	assert.equal(
		reason({ tool_name: "Bash", tool_input: { command: 'git commit -m "Say that rojo upload is for maintainers"' } }),
		undefined,
	);
});

test("the adopt kit's shared hooks and scripts are the template's", () => {
	const same = [
		[".agents/hooks/check.ts", ".baseplate/tooling/hooks/check.ts"],
		[".agents/hooks/fingerprint.ts", ".baseplate/tooling/hooks/fingerprint.ts"],
		[".agents/hooks/project.ts", ".baseplate/tooling/hooks/project.ts"],
		[".agents/scripts/studio-mcp.ts", ".baseplate/tooling/scripts/studio-mcp.ts"],
		[".agents/scripts/worktree.ts", ".baseplate/tooling/scripts/worktree.ts"],
	];
	for (const [kit, base] of same) {
		assert.equal(
			fs.readFileSync(path.join(TEMPLATE, "adopt", kit ?? ""), "utf8"),
			fs.readFileSync(path.join(TEMPLATE, "luau", "base", base ?? ""), "utf8"),
			`${kit} differs from the template's ${base}: copy the change over`,
		);
	}
});

/** An existing roblox-ts project, as `npm init roblox-ts game` makes one, with pnpm. */
function robloxTsProject(files: Record<string, string | undefined> = {}): string {
	return rojoProject({
		"rokit.toml": '[tools]\nrojo = "rojo-rbx/rojo@7.4.4"\n',
		"stylua.toml": undefined,
		"selene.toml": undefined,
		"default.project.json": JSON.stringify({
			name: "old-game",
			tree: {
				$className: "DataModel",
				ServerScriptService: { TS: { $path: "out/server" } },
				ReplicatedStorage: { rbxts_include: { $path: "include", node_modules: { $path: "node_modules/@rbxts" } } },
			},
		}),
		"package.json": JSON.stringify({
			name: "old-game",
			packageManager: "pnpm@9.15.0",
			devDependencies: { "roblox-ts": "3.0.0", "@rbxts/types": "1.0.0", eslint: "9.0.0", prettier: "3.0.0" },
		}),
		"pnpm-lock.yaml": "",
		"tsconfig.json": "{}",
		"eslint.config.mjs": "export default [];\n",
		"src/server/main.server.ts": 'print("hi");\n',
		...files,
	});
}

test("detects a roblox-ts project's package manager and code", () => {
	assert.deepEqual(packageManagerOf("pnpm@9.15.0+sha512.abc", []), { manager: "pnpm", version: "9.15.0" });
	assert.deepEqual(packageManagerOf(undefined, ["yarn.lock"]), { manager: "yarn", version: undefined });
	assert.deepEqual(packageManagerOf(undefined, []), { manager: "npm", version: undefined });
	const project = detectProject(robloxTsProject());
	assert.equal(project?.language, "typescript");
	assert.deepEqual(project?.sources, ["src"], "the TypeScript, not out/ or include/");
	assert.deepEqual(project?.node, {
		manager: "pnpm",
		managerVersion: "9.15.0",
		eslint: true,
		eslintMajor: 9,
		eslintProblem: undefined,
		prettier: true,
	});
});

test("ESLint runs in the check only with a config its major reads", () => {
	assert.deepEqual(eslintSetup("^9.0.0", ["eslint.config.mjs"]), { ok: true, problem: undefined, major: 9 });
	assert.deepEqual(eslintSetup("^8.57.0", [".eslintrc.json"]), { ok: true, problem: undefined, major: 8 });
	assert.equal(eslintSetup(undefined, ["eslint.config.js"]).ok, false, "no ESLint package");
	const broken = eslintSetup("^10.16.0", [".eslintrc"]);
	assert.equal(broken.ok, false);
	assert.match(broken.problem ?? "", /ESLint 10 reads only eslint\.config\.\*/);
});

test("a roblox-ts project's mise.toml compiles before it builds, and lints with its own packages", () => {
	const project = detectProject(robloxTsProject());
	assert.ok(project);
	const mise = miseToml(project, fs.readFileSync(path.join(TEMPLATE, "luau", "base", "mise.toml"), "utf8"), "agents");
	assert.match(mise, /^pnpm = "9\.15\.0"$/m, "the pnpm package.json names");
	assert.match(mise, /_\.path = \["\{\{config_root\}\}\/node_modules\/\.bin"\]/);
	assert.match(mise, /run = \[\n\t"pnpm install",\n\t"node .agents\/scripts\/setup.ts",\n\]/);
	assert.match(mise, /\t"rbxtsc",\n\t"rojo build default.project.json --output build\/game.rbxl",/);
	assert.match(mise, /\t"mise run --quiet build",\n\t"eslint src",\n\t"prettier --check src",/);
	assert.doesNotMatch(mise, /stylua|selene/i);
	const npm = miseToml(
		{
			...project,
			node: {
				manager: "npm",
				managerVersion: undefined,
				eslint: false,
				eslintMajor: undefined,
				eslintProblem: undefined,
				prettier: false,
			},
		},
		"",
		"tools",
	);
	assert.match(npm, /"npm install"/);
	assert.doesNotMatch(npm, /^pnpm = |"eslint |"prettier /m);
});

test("adopt takes a roblox-ts project, and its guard keeps edits out of rbxtsc's output", () => {
	const dir = robloxTsProject();
	const result = adopt(dir);
	assert.equal(result.status, 0, result.stdout);
	assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).baseplate.language, "typescript");
	const agents = fs.readFileSync(path.join(dir, "AGENTS.md.baseplate-new"), "utf8");
	assert.match(agents, /roblox-ts: TypeScript in `src\/`, which `rbxtsc` compiles/);
	assert.match(agents, /`pnpm add <package>`/);
	assert.equal(
		spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" }).status,
		1,
		"AGENTS.md clash",
	);
	fs.rmSync(path.join(dir, "AGENTS.md.baseplate-new"));
	assert.equal(spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" }).status, 0);

	assert.ok(isCompiled(dir));
	const where = { root: dir, start: dir, compiled: true };
	const edit = (file_path: string, tool_name = "Write") => guardReason({ tool_name, tool_input: { file_path } }, where);
	assert.match(edit("out/server/main.server.luau") ?? "", /rbxtsc's output/);
	assert.match(edit(path.join(dir, "include/RuntimeLib.lua")) ?? "", /rbxtsc's output/);
	assert.equal(edit("out/server/main.server.luau", "Read"), undefined, "reading it is fine");
	assert.equal(edit("src/server/main.server.ts"), undefined);
	assert.equal(
		guardReason({ tool_name: "Write", tool_input: { file_path: "out/x.luau" } }, { ...where, compiled: false }),
		undefined,
	);
	const patch = "*** Begin Patch\n*** Update File: out/server/main.server.luau\n*** End Patch";
	assert.match(
		guardReason({ tool_name: "apply_patch", tool_input: { command: patch } }, where) ?? "",
		/rbxtsc's output/,
	);
});

test("roblox-ts adoption follows the project's ESLint, package manager and compiler", () => {
	const eslint8 = detectProject(
		robloxTsProject({
			"eslint.config.mjs": undefined,
			".eslintrc.json": "{}",
			"package.json": JSON.stringify({ devDependencies: { "roblox-ts": "3.0.0", eslint: "^8.57.0" } }),
		}),
	);
	assert.ok(eslint8);
	assert.match(
		miseToml(eslint8, "", "tools"),
		/"eslint --ext \.ts,\.tsx src"/,
		"ESLint 8 finds .ts files only when told",
	);

	const yarn = robloxTsProject({
		"pnpm-lock.yaml": undefined,
		"package.json": JSON.stringify({ packageManager: "yarn@4.5.0", devDependencies: { "roblox-ts": "3.0.0" } }),
		"AGENTS.md": undefined,
	});
	assert.equal(adopt(yarn).status, 0);
	assert.match(fs.readFileSync(path.join(yarn, "AGENTS.md"), "utf8"), /`corepack yarn add <package>`/);
	assert.match(fs.readFileSync(path.join(yarn, "mise.toml"), "utf8"), /"corepack yarn install"/);

	const global = robloxTsProject({ "package.json": JSON.stringify({ devDependencies: { "@rbxts/types": "1.0.0" } }) });
	assert.match(JSON.parse(adopt(global).stdout).error, /doesn't list roblox-ts/);

	const luau = rojoProject({
		"package.json": JSON.stringify({ name: "tools", devDependencies: { eslint: "^9.0.0" } }),
		".eslintrc.json": "{}",
	});
	const warnings = JSON.parse(adopt(luau).stdout).warnings as string[];
	assert.ok(!warnings.some((warning) => /ESLint/.test(warning)), "a Luau project's check has no ESLint to warn about");
});

test("the guards stop Studio's multi_edit, not another server's tool of that name", () => {
	assert.match(guardReason({ tool_name: "mcp__Roblox_Studio__multi_edit", tool_input: {} }) ?? "", /code is in files/);
	assert.equal(guardReason({ tool_name: "mcp__filesystem__multi_edit", tool_input: { path: "src/a.ts" } }), undefined);
});

test("a place's project maps the code services, StarterPlayer's script folders inside StarterPlayer", () => {
	assert.deepEqual(placeTree(["ServerScriptService", "StarterPlayer.StarterPlayerScripts"]), {
		$className: "DataModel",
		ServerScriptService: { $path: "src/ServerScriptService" },
		StarterPlayer: { $className: "StarterPlayer", StarterPlayerScripts: { $path: "src/StarterPlayerScripts" } },
	});
	const services = [
		"ServerScriptService",
		"StarterPlayer.StarterPlayerScripts",
		"StarterPlayer.StarterCharacterScripts",
	];
	const child =
		"because The child 'StarterCharacterScripts' of Instance 'StarterPlayer' is present only in a project file";
	assert.deepEqual(missingServices(child, services), ["StarterPlayer.StarterCharacterScripts"]);
	const parent = "because The child 'StarterPlayer' of Instance 'place' is present only in a project file";
	assert.deepEqual(missingServices(parent, services), services.slice(1), "StarterPlayer takes both its folders");
	assert.deepEqual(missingServices("some other failure", services), []);
	assert.match(
		syncbackProblem(
			"must have a unique name.\n        The child 'Main' of 'ServerScriptService' is duplicated in the place file.",
		),
		/^ServerScriptService has more than one child named Main, .* give them different names in Studio/,
	);
	assert.deepEqual(
		outsideScripts("ServerScriptService.Main\nWorkspace.Door.Open\r\nSoundService.Music\n\n", ["ServerScriptService"]),
		["SoundService.Music", "Workspace.Door.Open"],
		"every script outside the mapped services, whichever service it's in",
	);
	const sourcemap = {
		name: "game",
		className: "DataModel",
		children: [
			{
				name: "ReplicatedStorage",
				className: "ReplicatedStorage",
				filePaths: ["src/ReplicatedStorage"],
				children: [
					{ name: "Util", className: "ModuleScript", filePaths: ["src/ReplicatedStorage/Util.luau"] },
					{
						name: "Car",
						className: "Model",
						filePaths: ["src/ReplicatedStorage/Car.rbxm"],
						children: [{ name: "Spin", className: "Script" }],
					},
				],
			},
		],
	};
	assert.deepEqual(scriptsInModels(sourcemap), ["ReplicatedStorage.Car.Spin"]);
	assert.deepEqual(scriptsInModels(null), [], "Rojo's sourcemap of a project without scripts is null");
});

test("extractPlace drops the services the place lacks, keeps those with something in them, and maps them", () => {
	const dir = tempDir();
	const calls: string[][] = [];
	const rojo: Run = (args) => {
		calls.push(args);
		if (args[0] === "sourcemap") return { status: 0, output: "null" };
		const project = args[1] ?? "";
		const tree = JSON.parse(fs.readFileSync(project, "utf8")).tree as Record<string, unknown>;
		if ("ReplicatedFirst" in tree) {
			return {
				status: 1,
				output: "because The child 'ReplicatedFirst' of Instance 'place' is present only in a project file",
			};
		}
		fs.writeFileSync(path.join(path.dirname(project), "src/ServerScriptService/Main.server.luau"), 'print("hi")\n');
		fs.mkdirSync(path.join(path.dirname(project), "src/ReplicatedStorage/Empty"));
		return { status: 0, output: "" };
	};
	const lune: Run = () => ({ status: 0, output: "ServerScriptService.Main\nWorkspace.Door.Open\n" });
	const out = extractPlace(dir, "Place.rbxl", { rojo, lune });
	assert.equal(calls.filter(([command]) => command === "syncback").length, 2, "retried once without ReplicatedFirst");
	assert.deepEqual(out, {
		services: ["ServerScriptService", "ReplicatedStorage"],
		outside: ["Workspace.Door.Open"],
		inModels: [],
	});
	assert.equal(fs.readFileSync(path.join(dir, "src/ServerScriptService/Main.server.luau"), "utf8"), 'print("hi")\n');
	assert.ok(fs.existsSync(path.join(dir, "src/ReplicatedStorage/Empty/.gitkeep")), "git keeps the empty folder");
	assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "default.project.json"), "utf8")).tree, {
		$className: "DataModel",
		ServerScriptService: { $path: "src/ServerScriptService" },
		ReplicatedStorage: { $path: "src/ReplicatedStorage" },
	});
	const failing: Run = () => ({ status: 1, output: "corrupt file" });
	assert.throws(() => extractPlace(tempDir(), "x.rbxl", { rojo: failing, lune }), /corrupt file/);
	assert.equal(extractPlace(tempDir(), "x.rbxl", { rojo, lune: failing }).outside, undefined, "unlisted, not empty");
});

const TEMPLATE_BASE = path.join(TEMPLATE, "luau", "base");
/** The template's own copy of a tool, run in `cwd`. */
const viaMise =
	(tool: string, cwd = TEMPLATE_BASE): Run =>
	(args) => {
		const bin = spawnSync("mise", ["which", tool], { cwd: TEMPLATE_BASE, encoding: "utf8" }).stdout.trim();
		const run = spawnSync(bin, args, { cwd, encoding: "utf8" });
		return { status: run.status ?? 1, output: run.status === 0 ? run.stdout : `${run.stdout}${run.stderr}` };
	};
const hasTools = ["rojo", "lune"].every(
	(tool) => spawnSync("mise", ["exec", "--", tool, "--version"], { cwd: TEMPLATE_BASE }).status === 0,
);

// A place as Studio saves one: parts of the same name straight in Workspace, a model in
// ReplicatedStorage whose children share names, and scripts in services the project won't map.
const MAKE_PLACE = `local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local Instance = roblox.Instance
local game = Instance.new("DataModel")
local function script(class, name, source, parent)
	local made = Instance.new(class)
	made.Name = name
	made.Source = source
	made.Parent = parent
	return made
end
local sss = game:GetService("ServerScriptService")
local code = Instance.new("Folder")
code.Name = "Code"
code.Parent = sss
script("Script", "Main", 'print("server")', code)
local storage = game:GetService("ReplicatedStorage")
script("ModuleScript", "Util", "return {}", storage)
local car = Instance.new("Model")
car.Name = "Car"
car.Parent = storage
for _ = 1, 2 do
	local wheel = Instance.new("Part")
	wheel.Name = "Wheel"
	wheel.Parent = car
end
script("Script", "Spin", "-- spins", car)
for _ = 1, 2 do
	local part = Instance.new("Part")
	part.Name = "Part"
	part.Anchored = true
	part.Parent = game:GetService("Workspace")
end
script("Script", "Music", "-- plays", game:GetService("SoundService"))
fs.writeFile(process.args[1], roblox.serializePlace(game))
`;

test("extractPlace makes a Rojo project from a real place", {
	skip: !hasTools && "needs mise and the template's Rojo and Lune",
}, () => {
	const source = tempDir();
	fs.writeFileSync(path.join(source, "make.luau"), MAKE_PLACE);
	const place = path.join(source, "Place.rbxl");
	const made = viaMise("lune")(["run", path.join(source, "make.luau"), place]);
	assert.equal(made.status, 0, made.output);

	const dir = tempDir();
	const out = extractPlace(dir, place, { rojo: viaMise("rojo", dir), lune: viaMise("lune", dir) });
	assert.deepEqual(out.services, ["ServerScriptService", "ReplicatedStorage"], "Workspace's twin parts don't stop it");
	assert.deepEqual(out.outside, ["SoundService.Music"]);
	assert.deepEqual(out.inModels, ["ReplicatedStorage.Car.Spin"], "a script syncback kept inside a binary model");
	assert.equal(
		fs.readFileSync(path.join(dir, "src/ServerScriptService/Code/Main.server.luau"), "utf8"),
		'print("server")',
	);
	const build = viaMise("rojo")([
		"build",
		path.join(dir, "default.project.json"),
		"--output",
		path.join(dir, "out.rbxl"),
	]);
	assert.equal(build.status, 0, build.output);
});

test("adopt starts a place's project only with mise to install Rojo, and from a place in its folder", () => {
	const dir = path.join(tempDir(), "studio-game");
	fs.mkdirSync(dir);
	fs.writeFileSync(path.join(dir, "Place.rbxl"), "");
	assert.match(JSON.parse(adopt(dir).stdout).error, /needs Rojo, which mise installs: run adopt without --no-install/);
	assert.ok(!fs.existsSync(path.join(dir, "mise.toml")), "nothing written");
	fs.writeFileSync(path.join(dir, "Other.rbxl"), "");
	assert.match(
		JSON.parse(adopt(dir).stdout).error,
		/several places .* create-baseplate adopt <folder> --place Other\.rbxl/,
	);
	assert.match(JSON.parse(adopt(dir, "--place", "Nope.rbxl").stdout).error, /no place Nope\.rbxl in its folder/);
	assert.match(
		JSON.parse(adopt(dir, "--place", "/elsewhere/Place.rbxl").stdout).error,
		/no place \/elsewhere\/Place\.rbxl/,
	);
	fs.writeFileSync(path.join(dir, "rokit.toml"), '[tools]\nrojo = "rojo-rbx/rojo@7.4.4"\n');
	assert.match(JSON.parse(adopt(dir, "--place", "Place.rbxl").stdout).error, /pins Rojo 7\.4\.4, .* Rojo 7\.5/);
	fs.rmSync(path.join(dir, "rokit.toml"));
	fs.mkdirSync(path.join(dir, "src"));
	assert.match(JSON.parse(adopt(dir, "--place", "Place.rbxl").stdout).error, /has a src folder already/);
	assert.match(JSON.parse(adopt(rojoProject(), "--place", "x.rbxl").stdout).error, /has a Rojo project file already/);
});

test("sync refuses a project whose adoption from a place never finished", () => {
	const dir = path.join(tempDir(), "half");
	fs.mkdirSync(dir);
	fs.writeFileSync(path.join(dir, "Place.rbxl"), "");
	fs.writeFileSync(
		path.join(dir, "package.json"),
		JSON.stringify({ name: "half", baseplate: { version: "0.0.0", language: "luau", adopted: "agents" } }),
	);
	const sync = spawnSync("node", [CLI, "sync"], { cwd: dir, encoding: "utf8" });
	assert.equal(sync.status, 1);
	assert.match(sync.stdout, /no Rojo project file: run create-baseplate adopt/);
});
