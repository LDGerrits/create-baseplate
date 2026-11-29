import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { miseToml } from "../src/domain/adopt/adopt.ts";
import { detectProject } from "../src/domain/adopt/detect.ts";
import { guardReason } from "../template/luau/adopt/.agents/hooks/guard.ts";
import { parsePins, pinDrift } from "../template/luau/adopt/.agents/scripts/tool-pins.ts";
import { CLI, create, GIT_IDENTITY, tempDir } from "./helpers.ts";

const TEMPLATE = path.join(import.meta.dirname, "..", "template", "luau");

/** An existing Rojo project, managed with Rokit, with StyLua and Selene configured. */
function rojoProject(files: Record<string, string> = {}): string {
	const dir = path.join(tempDir(), "old-game");
	const all: Record<string, string> = {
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
	const mise = miseToml(project, fs.readFileSync(path.join(TEMPLATE, "base", "mise.toml"), "utf8"), "agents");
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
	const ts = rojoProject({ "package.json": JSON.stringify({ devDependencies: { "@rbxts/types": "1.0.0" } }) });
	assert.match(JSON.parse(adopt(ts).stdout).error, /roblox-ts project/);
	const mise = rojoProject({ "mise.toml": "[tools]\n" });
	assert.match(JSON.parse(adopt(mise).stdout).error, /already has a mise\.toml/);
	assert.match(JSON.parse(adopt(tempDir()).stdout).error, /holds no Roblox project/);

	const place = path.join(tempDir(), "old");
	fs.mkdirSync(place);
	fs.writeFileSync(path.join(place, "place.rbxl"), "");
	const placeOnly = JSON.parse(create(path.dirname(place), "old").stdout).error as string;
	assert.match(placeOnly, /holds a Roblox project\. It has no Rojo project file/);
	assert.doesNotMatch(placeOnly, /run create-baseplate adopt/, "no pointer to what adopt refuses");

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
		[".agents/hooks/run", ".agents/hooks/run"],
		[".agents/hooks/check.ts", ".agents/hooks/check.ts"],
		[".agents/hooks/fingerprint.ts", ".agents/hooks/fingerprint.ts"],
		[".agents/hooks/project.ts", ".agents/hooks/project.ts"],
		[".agents/scripts/studio-mcp.ts", "scripts/studio-mcp.ts"],
		[".agents/scripts/worktree.ts", "scripts/worktree.ts"],
	];
	for (const [kit, base] of same) {
		assert.equal(
			fs.readFileSync(path.join(TEMPLATE, "adopt", kit ?? ""), "utf8"),
			fs.readFileSync(path.join(TEMPLATE, "base", base ?? ""), "utf8"),
			`${kit} differs from the template's ${base}: copy the change over`,
		);
	}
});
