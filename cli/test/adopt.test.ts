import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { adoptAgents, adoptKit, adoptTools, ignoreGenerated, limitTsconfig } from "../src/domain/adopt/adopt.ts";
import { detectProject, eslintSetup, packageManagerOf } from "../src/domain/adopt/detect.ts";
import { hasThinKit, migrateThinMise } from "../src/domain/adopt/migrate.ts";
import {
	extractPlace,
	missingServices,
	outsideScripts,
	placeTree,
	type Run,
	scriptsInModels,
	syncbackProblem,
} from "../src/domain/adopt/place.ts";
import { modelOf } from "../src/domain/kit/kit.ts";
import { parsePins, pinDrift } from "../template/shared/.baseplate/tooling/lib/tool-pins.ts";
import { CLI, create, GAMES, GIT_IDENTITY, needGames, recordOf, saveRecord, tempDir, test } from "./helpers.ts";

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

const adopt = (dir: string, ...args: string[]) => {
	needGames();
	return adoptNow(dir, ...args);
};
const adoptNow = (dir: string, ...args: string[]) =>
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

const KIT_VERSION = (
	JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")) as { version: string }
).version;
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const sync = (dir: string, ...args: string[]) => {
	needGames();
	return spawnSync("node", [CLI, "sync", ...args], {
		cwd: dir,
		encoding: "utf8",
		env: { ...process.env, ...GIT_IDENTITY },
	});
};

test("adopt gives a Rojo project the kit it qualifies for, beside its own files, and sync keeps it current", () => {
	const dir = rojoProject();
	const result = adopt(dir, "--agents", "claude");
	assert.equal(result.status, 0, result.stderr);
	const out = JSON.parse(result.stdout) as { added: string[]; clashes: string[]; imported: string };
	assert.equal(out.imported, "rokit.toml");
	assert.deepEqual(out.clashes, ["AGENTS.md"]);
	assert.equal(read(dir, "AGENTS.md"), "# Our own notes\n");
	for (const file of [
		"mise.toml",
		".baseplate/tooling/tasks.toml",
		".baseplate/tooling/scripts/check.ts",
		".agents/hooks/run",
		".agents/skills/drive-studio/SKILL.md",
		".claude/settings.json",
		".vscode/settings.json",
		".luaurc",
		".baseplate/project.json",
		".baseplate/tooling/package.json",
		".baseplate/tooling/pnpm-lock.yaml",
	]) {
		assert.ok(out.added.includes(file), file);
	}
	for (const none of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.node.json"]) {
		assert.ok(!fs.existsSync(path.join(dir, none)), `a Luau project doesn't get a ${none} for the kit`);
	}
	assert.match(read(dir, "tsconfig.json"), /"files": \[\]/, "its tsconfig.json only points editors at the tooling's");
	for (const gone of [".agents/scripts", ".agents/package.json", ".codex", ".cursor", "world", "src/app"]) {
		assert.ok(!fs.existsSync(path.join(dir, gone)), `${gone} isn't there`);
	}
	assert.ok(
		!out.added.some((file) => /skills\/(add-feature|build-ui|write-tests)|rogen/.test(file)),
		"no starter skill",
	);
	assert.ok((fs.statSync(path.join(dir, ".agents/hooks/run")).mode & 0o111) !== 0, "the hook runner stays executable");

	const agents = read(dir, "AGENTS.md.baseplate-new");
	assert.match(agents, /^# old-game\n\nA Roblox game in Luau that existed before Baseplate's agent setup/);
	assert.match(agents, /`rokit\.toml` pins the tools too/);
	assert.match(agents, /## Where code goes[\s\S]*`src\/`, `ServerScriptService`: runs only on the server/);
	assert.match(agents, /There are no tests yet/);
	assert.doesNotMatch(agents, /Rogen|Vide|Flamework/);

	const mise = read(dir, "mise.toml");
	assert.match(mise, /^"github:rojo-rbx\/rojo" = "7\.4\.4"$/m);
	assert.match(mise, /^"aqua:Kampfkarren\/selene" = "0\.27\.1"$/m, "selene from aqua, as the template has it");
	assert.match(mise, /^"github:JohnnyMorganz\/StyLua" = /m, "the project configures StyLua");
	assert.doesNotMatch(mise, /wally|roblox-engine-emulator|sloptor/i, "no tool the project has no use for");
	assert.match(mise, /includes = \["\.baseplate\/tooling\/tasks\.toml"\]/);

	assert.deepEqual(recordOf(dir), {
		name: "old-game",
		version: KIT_VERSION,
		language: "luau",
		adopted: "agents",
		agents: ["claude"],
	});
	assert.deepEqual(Object.keys(JSON.parse(read(dir, ".baseplate/tooling/package.json")).devDependencies), [
		"@types/cross-spawn",
		"@types/node",
		"cross-spawn",
		"lint-staged",
		"rbx-forge",
	]);
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/packages")), "no group of packages: it uses none");
	assert.doesNotMatch(mise, /packages\//, "and no path for one");
	assert.match(mise, /^pnpm = /m, "pnpm installs the kit's packages");
	assert.match(read(dir, ".gitignore"), /^\/build$/m);
	assert.match(read(dir, ".gitignore"), /^sourcemap\.json$/m);

	assert.equal(sync(dir, "--check").status, 1, "the AGENTS.md clash is still unmerged");
	assert.match(sync(dir, "--check").stdout, /AGENTS\.md\.baseplate-new isn't merged yet/);
	fs.rmSync(path.join(dir, "AGENTS.md.baseplate-new"));
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("an adopted project installs the groups of the kit's packages it uses and no others", () => {
	const groups = (dir: string) => {
		const folder = path.join(dir, ".baseplate/tooling/packages");
		return fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
	};
	const biome = rojoProject({ "biome.json": "{}\n", "AGENTS.md": undefined });
	assert.equal(adopt(biome, "--agents", "claude").status, 0);
	assert.deepEqual(groups(biome), []);
	const mise = read(biome, "mise.toml");
	assert.match(mise, /^"aqua:biomejs\/biome" = /m);
	assert.doesNotMatch(mise, /packages\//);
	assert.equal(sync(biome, "--check").status, 0, sync(biome, "--check").stdout);

	const rogen = rojoProject({ "default.rogen.json": "{}\n" });
	assert.equal(adopt(rogen, "--agents", "claude").status, 0);
	assert.deepEqual(groups(rogen), ["rogen"]);
});

test("adopt names the project as package.json does, or names it in the record, so sync agrees", () => {
	const named = rojoProject({ "package.json": JSON.stringify({ name: "@studio/coin-rush" }) });
	fs.rmSync(path.join(named, "AGENTS.md"));
	assert.equal(adopt(named).status, 0);
	assert.match(read(named, "AGENTS.md"), /^# @studio\/coin-rush\n/);
	assert.equal(sync(named, "--check").status, 0);

	const unnamed = rojoProject({ "package.json": JSON.stringify({ private: true }) });
	assert.equal(adopt(unnamed).status, 0);
	assert.equal(recordOf(unnamed).name, "old-game");
	assert.equal(read(unnamed, "package.json"), JSON.stringify({ private: true }), "package.json is as it was");
	fs.rmSync(path.join(unnamed, "AGENTS.md.baseplate-new"));
	assert.equal(sync(unnamed, "--check").status, 0);
});

test("adopt leaves a project's package.json and lockfile as they are, and installs the kit's packages in the tooling", () => {
	const original = '{\n  "name": "x",\n  "devDependencies": { "prettier": "3.0.0" }\n}\n';
	const dir = rojoProject({ "package.json": original, "package-lock.json": "{}" });
	assert.equal(adopt(dir).status, 0);
	assert.equal(read(dir, "package.json"), original, "not a byte of it");
	assert.equal(read(dir, "package-lock.json"), "{}");
	const mise = read(dir, "mise.toml");
	assert.match(mise, /^pnpm = /m, "pnpm installs the kit's packages, whatever the project uses");
	assert.doesNotMatch(
		mise,
		/\[tasks\.(deps|install)\]/,
		"a Luau project's own Node packages aren't the kit's to install",
	);
});

test("adopt writes nothing when package.json can't be read, and takes a project it gave the tools alone", () => {
	const broken = rojoProject({ "package.json": '{ "name": "x", }' });
	const refused = adopt(broken);
	assert.equal(refused.status, 1);
	assert.match(JSON.parse(refused.stdout).error, /package\.json can't be read/);
	assert.ok(!fs.existsSync(path.join(broken, "mise.toml")) && !fs.existsSync(path.join(broken, ".baseplate")));

	const dir = rojoProject();
	assert.equal(adopt(dir, "--tools-only").status, 0);
	const again = adopt(dir);
	assert.equal(again.status, 0, again.stdout);
	const out = JSON.parse(again.stdout) as { added: string[]; clashes: string[] };
	assert.ok(out.added.includes(".claude/CLAUDE.md"), "the agent files come in");
	assert.deepEqual(out.clashes, ["AGENTS.md", "mise.toml"], "its own mise.toml is the tools-only one, to merge");
	assert.equal(recordOf(dir).adopted, "agents");
});

test("adopt --tools-only adds the tooling and the check, and no agent files", () => {
	const dir = rojoProject();
	const result = adopt(dir, "--tools-only");
	assert.equal(result.status, 0, result.stderr);
	const { added } = JSON.parse(result.stdout) as { added: string[] };
	assert.ok(
		added.every((file) =>
			/^\.baseplate\/(tooling\/|project\.json$)|^(mise\.toml|\.gitignore|\.luaurc|\.vscode\/settings\.json)$/.test(
				file,
			),
		),
		added.join(),
	);
	assert.ok(added.includes(".baseplate/tooling/scripts/check.ts"));
	assert.ok(!fs.existsSync(path.join(dir, ".agents")) && !fs.existsSync(path.join(dir, ".baseplate/agent-files.json")));
	assert.match(
		read(dir, "mise.toml"),
		/\[tasks\.install\][\s\S]*"mise run generate",\n\]/,
		"install doesn't register agents",
	);
	assert.equal(sync(dir).status, 0, "sync brings its tooling up to date");
});

test("a project with Wally, Jest and a spec gets the tests' skill, the engine emulator and the Tests section", () => {
	const jest = rojoProject({
		"wally.toml":
			'[package]\nname = "a/b"\nversion = "0.1.0"\nregistry = "x"\nrealm = "shared"\n[dependencies]\n[dev-dependencies]\nJest = "jsdotlua/jest@=3.10.0"\nJestGlobals = "jsdotlua/jest-globals@=3.10.0"\n',
		"src/Thing.spec.luau": "return nil\n",
	});
	assert.equal(adopt(jest).status, 0);
	assert.ok(fs.existsSync(path.join(jest, ".agents/skills/write-tests/SKILL.md")));
	const skill = read(jest, ".agents/skills/write-tests/SKILL.md");
	assert.doesNotMatch(skill, /<!--|test:engine|End-to-end tests|DevPackages/, "the starter's examples are marked out");
	assert.match(skill, /Tests run in \*\*ree\*\*/);
	assert.match(read(jest, "mise.toml"), /roblox-engine-emulator/);
	assert.match(read(jest, "mise.toml"), /wally-package-types/);
	assert.match(
		read(jest, "AGENTS.md.baseplate-new"),
		/## Tests\n\n`mise run test` runs the project's specs offline in ree/,
	);
	assert.doesNotMatch(read(jest, ".baseplate/tooling/tasks.toml"), /test:engine/);
	assert.match(read(jest, ".baseplate/tooling/tasks.toml"), /^\[test\]/m);

	const none = rojoProject();
	assert.equal(adopt(none).status, 0);
	assert.ok(!fs.existsSync(path.join(none, ".agents/skills/write-tests")), "no Jest, no skill for it");
});

test("a project with its own Biome keeps it: its files are as they were, and mise pins none beside it", () => {
	const own = '{\n\t"$schema": "./node_modules/@biomejs/biome/configuration_schema.json"\n}\n';
	const dir = robloxTsProject({
		"biome.json": own,
		"package.json": JSON.stringify({ name: "x", devDependencies: { "roblox-ts": "3.0.0", "@biomejs/biome": "2.6.6" } }),
		"AGENTS.md": undefined,
	});
	const before = read(dir, "package.json");
	assert.equal(adopt(dir, "--agents", "claude").status, 0);
	assert.equal(read(dir, "biome.json"), own);
	assert.equal(read(dir, "package.json"), before);
	assert.doesNotMatch(read(dir, "mise.toml"), /biome/);
	assert.doesNotMatch(read(dir, ".vscode/settings.json"), /biome\.lsp\.bin/);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("a roblox-ts project keeps its package manager and rbxtsc, and its tsconfig gets an include", () => {
	const original = JSON.stringify({ name: "x", devDependencies: { "roblox-ts": "3.0.0", "@rbxts/types": "1.0.0" } });
	const dir = robloxTsProject({
		"pnpm-lock.yaml": undefined,
		"package-lock.json": "{}",
		"package.json": original,
		"tsconfig.json": '{\n\t// comment\n\t"compilerOptions": { "rootDir": "src" }\n}\n',
		"eslint.config.mjs": undefined,
		"AGENTS.md": undefined,
	});
	const result = adopt(dir);
	assert.equal(result.status, 0, result.stdout);
	assert.match(read(dir, "tsconfig.json"), /^\{\n\t"include": \["src"\],\n\t\/\/ comment/);
	assert.ok(
		(JSON.parse(result.stdout).edited as string[]).some((change) => change.startsWith("tsconfig.json")),
		"the tsconfig change is reported",
	);
	const mise = read(dir, "mise.toml");
	assert.match(mise, /\[tasks\.compile\][\s\S]*run = "rbxtsc"/);
	assert.doesNotMatch(mise, /sloptor/);
	assert.match(mise, /^pnpm = /m, "pnpm installs the kit's packages, npm the project's");
	assert.match(
		mise,
		/\[tasks\.deps\][\s\S]*"pnpm install --dir \.baseplate\/tooling --frozen-lockfile --silent",\n\t"npm install --no-audit --no-fund --silent",/,
	);
	assert.match(
		mise,
		/\[tasks\.install\][\s\S]*"pnpm install --dir \.baseplate\/tooling --frozen-lockfile",\n\t"npm install --no-audit --no-fund",\n\t"mise run generate",/,
	);
	const agents = read(dir, "AGENTS.md");
	assert.match(agents, /`rbxtsc` compiles the TypeScript in `src\/` to Luau in `out\/`/);
	assert.match(agents, /add one with `npm install <name>`/);
	assert.equal(read(dir, "package.json"), original, "the project's package.json is as it was");
	assert.equal(read(dir, "package-lock.json"), "{}");
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("the full kit's guard keeps edits out of rbxtsc's output and tools to the project's package manager", () => {
	const dir = robloxTsProject();
	assert.equal(adopt(dir, "--agents", "claude").status, 0);
	const guard = (payload: object) =>
		spawnSync("node", [path.join(dir, ".baseplate/tooling/hooks/guard.ts"), "claude"], {
			cwd: dir,
			input: JSON.stringify(payload),
			encoding: "utf8",
		}).stdout;
	assert.match(guard({ tool_name: "Write", tool_input: { file_path: "out/server/main.server.luau" } }), /deny/);
	assert.match(guard({ tool_name: "Bash", tool_input: { command: "npm install left-pad" } }), /pnpm's/);
	assert.equal(guard({ tool_name: "Bash", tool_input: { command: "pnpm add left-pad" } }), "");
	assert.equal(guard({ tool_name: "Bash", tool_input: { command: "rbxtsc" } }), "");
});

test("sync of an empty project and an adopted one reads the project's own files", () => {
	const dir = rojoProject({ "AGENTS.md": undefined });
	assert.equal(adopt(dir).status, 0);
	assert.doesNotMatch(read(dir, "AGENTS.md"), /add one to `wally\.toml`/);
	fs.writeFileSync(
		path.join(dir, "wally.toml"),
		'[package]\nname = "a/b"\nversion = "0.1.0"\nregistry = "x"\nrealm = "shared"\n[dependencies]\n',
	);
	const result = sync(dir);
	assert.equal(result.status, 0, result.stdout);
	assert.match(read(dir, "AGENTS.md"), /add one to `wally\.toml`/, "the Packages lines for a project with Wally");
});

test("a project adopted with the thin kit gets the full kit on its first sync", () => {
	const dir = rojoProject({
		"mise.toml": `[tools]\nnode = "24"\n"github:rojo-rbx/rojo" = "7.4.4"\n"github:JohnnyMorganz/StyLua" = "2.0.0"\n\n[tasks.install]\nrun = ["node .agents/scripts/setup.ts"]\n\n[tasks.build]\nrun = ["rojo build default.project.json --output build/game.rbxl"]\n\n[tasks.check]\nrun = [\n\t"mise run --quiet build",\n\t"stylua --check src",\n\t"lune run tests",\n\t"node .agents/scripts/check-passed.ts",\n]\n\n[tasks.mine]\nrun = "echo mine"\n`,
		"package.json": JSON.stringify({
			name: "old-game",
			baseplate: { version: "0.2.0", language: "luau", adopted: "agents" },
		}),
		".agents/package.json": '{ "type": "module" }\n',
		".agents/hooks/guard.ts": "// old guard\n",
		".agents/hooks/run": "#!/bin/sh\n# old\n",
		".agents/scripts/check-passed.ts": "// old\n",
		".agents/scripts/setup.ts": "// old\n",
		"AGENTS.md": undefined,
	});
	const old = Object.fromEntries(
		[
			".agents/package.json",
			".agents/hooks/guard.ts",
			".agents/hooks/run",
			".agents/scripts/check-passed.ts",
			".agents/scripts/setup.ts",
		].map((file) => [file, read(dir, file)]),
	);
	fs.mkdirSync(path.join(dir, ".baseplate"), { recursive: true });
	fs.writeFileSync(path.join(dir, ".baseplate/agent-files.json"), JSON.stringify({ version: "0.2.0", files: old }));
	assert.equal(sync(dir, "--check").status, 1, "--check says the project needs it");
	const result = sync(dir);
	assert.equal(result.status, 0, result.stdout);
	for (const gone of [".agents/package.json", ".agents/hooks/guard.ts", ".agents/scripts"]) {
		assert.ok(!fs.existsSync(path.join(dir, gone)), `${gone} is gone`);
	}
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/scripts/check.ts")));
	assert.match(read(dir, ".agents/hooks/run"), /\.baseplate\/tooling\/hooks/, "the shim the kit's hooks call");
	const mise = read(dir, "mise.toml");
	assert.match(mise, /^"github:JohnnyMorganz\/StyLua" = "2\.0\.0"$/m, "the project's pin stays");
	assert.match(mise, /luau-lsp/, "the kit's tools join");
	assert.match(mise, /\[tasks\.mine\]/);
	assert.doesNotMatch(mise, /\[tasks\.(check|build)\]|check-passed/);
	assert.match(mise, /\[tasks\.project-check\][\s\S]*"lune run tests"/);
	assert.match(result.stdout, /project-check/);
	assert.equal(recordOf(dir).adopted, "agents", "the record moved out of package.json");
	assert.equal(JSON.parse(read(dir, "package.json")).baseplate, undefined);
	assert.equal(
		JSON.parse(read(dir, "package.json")).devDependencies,
		undefined,
		"the kit's packages aren't added to it",
	);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

const THIN = { sources: ["src"], projectFile: "default.project.json" };

test("migrateThinMise keeps the project's pins and own tasks, and moves its own check steps aside", () => {
	const { text, ownSteps } = migrateThinMise(
		'[tools]\nrojo = "1"\n"x" = "2"\n\n[tasks.check]\nrun = ["selene src", "lune run t"]\n',
		'# note\n[tools]\nrojo = "9"\nnew = "3"\n\n[settings]\nlocked = true\n',
		THIN,
	);
	assert.deepEqual(ownSteps, ["lune run t"]);
	assert.match(text, /rojo = "1"/);
	assert.match(text, /new = "3"/);
	assert.match(text, /"x" = "2"/);
	assert.match(text, /\[settings\]\nlocked = true/);
	assert.match(text, /\[tasks\.project-check\]/);
	assert.doesNotMatch(text, /\[tasks\.check\]/);
});

test("migrating the thin kit keeps the project's [env], [settings], install and build steps, and a check step that only starts like one adopt wrote", () => {
	const old = [
		"[tools]",
		'node = "24"',
		"",
		"[settings]",
		"locked = true",
		'lockfile_platforms = ["linux-x64", "linux-arm64", "macos-arm64", "macos-x64", "windows-x64", "windows-arm64"]',
		"experimental = true",
		"",
		"[env]",
		'_.path = ["{{config_root}}/node_modules/.bin"]',
		'MY_FLAG = "1"',
		"",
		"[tasks.install]",
		'description = "Install the packages and set up this clone; safe to rerun"',
		'run = ["pnpm install", "lune run tools/fetch.luau", "node .agents/scripts/setup.ts"]',
		"",
		"[tasks.build]",
		'description = "My own build"',
		"run = [",
		'\t"darklua process src out",',
		'\t"rojo build default.project.json --output build/game.rbxl",',
		"]",
		"",
		"[tasks.check]",
		"run = [",
		'\t"mise run --quiet build",',
		'\t"stylua --check src",',
		'\t"stylua --check src --verbose",',
		'\t"selene src tests",',
		'\t"node .agents/scripts/check-passed.ts",',
		"]",
		"",
	].join("\n");
	const fresh = [
		"[tools]",
		'node = "24"',
		"",
		"[settings]",
		"locked = true",
		'lockfile_platforms = ["linux-x64", "macos-arm64", "windows-x64"]',
		"",
		"[env]",
		'_.path = ["{{config_root}}/node_modules/.bin"]',
		'NODE_USE_ENV_PROXY = "1"',
		"",
		"[task_config]",
		'includes = [".baseplate/tooling/tasks.toml"]',
		"",
	].join("\n");
	const { text, ownSteps, notes } = migrateThinMise(old, fresh, THIN);
	assert.match(text, /^experimental = true$/m, "the project's [settings] key stays");
	assert.match(
		text,
		/^lockfile_platforms = \["linux-x64", "macos-arm64", "windows-x64"\]$/m,
		"the one adopt wrote is the kit's now",
	);
	assert.match(text, /^MY_FLAG = "1"$/m, "the project's [env] key stays");
	assert.match(text, /^NODE_USE_ENV_PROXY = "1"$/m, "and the kit's");
	assert.equal((text.match(/^_\.path/gm) ?? []).length, 1);
	assert.deepEqual(ownSteps, ["stylua --check src --verbose", "selene src tests"]);
	assert.match(text, /\[tasks\.project-check\][\s\S]*"stylua --check src --verbose"[\s\S]*"selene src tests"/);
	assert.doesNotMatch(text, /\[tasks\.project-check\][\s\S]*"mise run --quiet build"/);
	assert.match(text, /\[tasks\.project-install\][\s\S]*"lune run tools\/fetch\.luau"/);
	assert.doesNotMatch(text, /\[tasks\.project-install\][\s\S]*(pnpm install|setup\.ts)/);
	assert.match(text, /\[tasks\.project-build\][\s\S]*"darklua process src out"/);
	assert.doesNotMatch(text, /\[tasks\.project-build\][\s\S]*rojo build/);
	assert.match(text, /description = "My own build"/, "a description the project wrote stays");
	assert.doesNotMatch(text, /^\[tasks\.(check|build|install)\]/m);
	for (const mentioned of ["MY_FLAG", "experimental", "project-install", "project-build", "project-check"]) {
		assert.ok(
			notes.some((note) => note.includes(mentioned)),
			`reports ${mentioned}`,
		);
	}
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
		biome: false,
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
const hasTools =
	GAMES &&
	["rojo", "lune"].every(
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
	skip: !GAMES
		? "makes a place from Studio's: CI runs it, or BASEPLATE_GAME_TESTS=1"
		: !hasTools && "needs mise and the template's Rojo and Lune",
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

test("the kit never writes over a project file of the project's own, whatever the project calls it", () => {
	// A project whose only project file is game.project.json, beside a test.project.json of its own.
	const own = {
		"default.project.json": undefined,
		"game.project.json": JSON.stringify({
			name: "old-game",
			tree: { $className: "DataModel", ServerScriptService: { $path: "src" } },
		}),
		"test.project.json": '{ "name": "mine", "tree": { "$className": "DataModel" } }\n',
	};
	const dir = rojoProject(own);
	const before = { game: read(dir, "game.project.json"), test: read(dir, "test.project.json") };
	assert.equal(detectProject(dir)?.projectFile, "game.project.json");
	const result = adopt(dir);
	assert.equal(result.status, 0, result.stdout);
	assert.equal(modelOf(dir).codeProject, "game.project.json", "the model reads the project's file, whatever its name");
	const run = spawnSync("node", [".baseplate/tooling/scripts/game-project.ts", "--test"], {
		cwd: dir,
		encoding: "utf8",
	});
	// It writes the sourcemap with Rojo last, which this machine may not have: the project files come first.
	assert.ok(run.status === 0 || /rojo sourcemap/.test(run.stderr), `${run.stdout}${run.stderr}`);
	assert.equal(read(dir, "game.project.json"), before.game, "its own game.project.json is as it was");
	assert.equal(read(dir, "test.project.json"), before.test, "and its own test.project.json");
	assert.match(read(dir, "baseplate.game.project.json"), /"\$path": "src"/, "the generated game is named apart");
	assert.ok(fs.existsSync(path.join(dir, "baseplate.test.project.json")));
	const ignored = read(dir, ".gitignore").split("\n");
	assert.ok(ignored.includes("baseplate.game.project.json") && ignored.includes("baseplate.test.project.json"));
	assert.ok(
		!ignored.includes("game.project.json") && !ignored.includes("test.project.json"),
		"never the project's own",
	);
	assert.match(
		read(dir, ".vscode/settings.json"),
		/"luau-lsp\.sourcemap\.rojoProjectFile": "baseplate\.game\.project\.json"/,
	);
	// The guard stops edits to what the tooling writes, not to the project's own files.
	const probe = (file: string) =>
		spawnSync("node", [".baseplate/tooling/hooks/guard.ts"], {
			cwd: dir,
			input: JSON.stringify({
				tool_name: "Write",
				cwd: dir,
				tool_input: { file_path: path.join(dir, file), content: "{}" },
			}),
			encoding: "utf8",
		}).stdout;
	assert.match(probe("baseplate.game.project.json"), /generated/);
	assert.equal(probe("game.project.json"), "", "the project's own file is the agent's to edit");
});

test("adopt reports every change to the project's own files, and leaves package.json as it is", () => {
	const original = '{"name":"one-line","scripts":{"build":"rojo build"}}\n';
	const dir = rojoProject({
		"package.json": original,
		".gitignore": "build/\n*.rbxl\n!.env.example\n",
	});
	const result = adopt(dir);
	assert.equal(result.status, 0, result.stdout);
	const out = JSON.parse(result.stdout) as { edited: string[] };
	assert.equal(read(dir, "package.json"), original, "not a byte of it");
	assert.ok(!out.edited.some((change) => change.startsWith("package.json")), out.edited.join("\n"));
	const ignore = out.edited.find((change) => change.startsWith(".gitignore"));
	assert.ok(
		ignore !== undefined && !/(^|, )\/build(,|$)/.test(ignore) && !/!\/\.env\.example/.test(ignore),
		"build/ is /build, and !/.env.example is !.env.example",
	);
});

test("ignoreGenerated adds a line once: slashes and negations compare as git reads them", () => {
	const dir = tempDir();
	fs.writeFileSync(path.join(dir, ".gitignore"), "build\n.env\n!.env.example\n/.env.*\n");
	const first = ignoreGenerated(dir, "luau");
	assert.ok(!first.includes("/build") && !first.includes("/.env") && !first.includes("!/.env.example"), first.join());
	assert.deepEqual(ignoreGenerated(dir, "luau"), [], "a second run adds nothing");
	fs.writeFileSync(path.join(dir, "baseplate.game.project.json"), "{}");
	fs.writeFileSync(path.join(dir, "game.project.json"), "{}");
	const lines = read(dir, ".gitignore").split("\n");
	assert.equal(lines.filter((line) => /\.env\.example/.test(line)).length, 1, "the negation is there once");
	assert.ok(!lines.includes("game.project.json"));
});

test("adopting a project with its own AGENTS.md and agent settings merges the hooks in and keeps AGENTS.md", () => {
	const settings =
		'{\n  "model": "opus",\n  "permissions": { "allow": ["Bash(rojo:*)"], "deny": ["Read(./secret)"] },\n  "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "echo mine" }] }] }\n}\n';
	const dir = rojoProject({ ".claude/settings.json": settings });
	const result = adopt(dir, "--agents", "claude");
	assert.equal(result.status, 0, result.stdout);
	const out = JSON.parse(result.stdout) as { edited: string[]; warnings: string[]; clashes: string[] };
	const merged = JSON.parse(read(dir, ".claude/settings.json")) as Record<string, any>;
	assert.equal(merged.model, "opus");
	assert.deepEqual(
		merged.permissions.allow.slice(0, 2),
		["Bash(rojo:*)", "Bash(mise run *)"],
		"theirs first, ours after",
	);
	assert.ok(merged.permissions.deny.includes("Read(./secret)") && merged.permissions.deny.includes("Read(./.env)"));
	assert.equal(merged.hooks.Stop[0].hooks[0].command, "echo mine", "their hook stays first");
	assert.match(JSON.stringify(merged.hooks.Stop), /check\.ts claude/, "the check's hook is appended");
	assert.match(JSON.stringify(merged.hooks.PreToolUse), /guard\.ts claude/, "the guard is active");
	assert.ok(!fs.existsSync(path.join(dir, ".claude/settings.json.baseplate-new")));
	assert.ok(out.edited.some((change) => change.startsWith(".claude/settings.json")));
	assert.deepEqual(out.clashes, ["AGENTS.md"]);
	assert.ok(
		out.warnings.some((warning) =>
			/^AGENTS\.md was already there, so yours stays[\s\S]*merge what you want of it into AGENTS\.md/.test(warning),
		),
	);
	// agent-files.ts doesn't fail the install over the clash, and words it for an adopted project.
	const script = spawnSync("node", [".baseplate/tooling/scripts/agent-files.ts"], { cwd: dir, encoding: "utf8" });
	assert.equal(script.status, 0, script.stdout);
	assert.match(
		script.stdout,
		/AGENTS\.md\.baseplate-new holds Baseplate's version of AGENTS\.md, which was there before Baseplate/,
	);
	assert.doesNotMatch(script.stdout, /template's update/);
	const again = adopt(dir, "--agents", "claude");
	assert.equal(JSON.parse(again.stdout).alreadyAdopted, true, "a rerun is a no-op that points to sync");
	assert.equal(read(dir, ".claude/settings.json"), read(dir, ".claude/settings.json"));
	assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md.baseplate-new.baseplate-new")));
});

test("AGENTS.md is composed after the baseline and recorded as the kit wrote it, so a rerun and sync agree", () => {
	const dir = rojoProject({ "AGENTS.md": undefined });
	const project = detectProject(dir);
	assert.ok(project !== undefined);
	const spec = { name: "old-game", adoption: "agents" as const, agents: ["claude" as const], version: KIT_VERSION };
	let result = adoptTools(dir, project, spec);
	result = adoptKit(dir, spec, result);
	assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md")), "not written with the kit's other files");
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/agent-files.json")), "nor recorded yet");
	// The baseline turns a step off, as baseline.ts does in the record.
	saveRecord(dir, { ...recordOf(dir), check: { off: { analyze: "failing when adopted" } } });
	adoptAgents(dir, spec, result);
	assert.match(read(dir, "AGENTS.md"), /The check leaves out `analyze` \(failing when adopted\)/);
	assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md.baseplate-new")));
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
	const rerun = adopt(dir);
	assert.equal(JSON.parse(rerun.stdout).alreadyAdopted, true);
	assert.ok(!fs.existsSync(path.join(dir, "AGENTS.md.baseplate-new")), "a rerun writes nothing beside AGENTS.md");
});

test("a project without ESLint, StyLua or Selene is told of none of them", () => {
	const luau = rojoProject({ "stylua.toml": undefined, "selene.toml": undefined, "AGENTS.md": undefined });
	assert.equal(adopt(luau).status, 0);
	const luauText = read(luau, "AGENTS.md");
	assert.doesNotMatch(luauText, /selene|stylua/i);
	const ts = robloxTsProject({ "eslint.config.mjs": undefined, "AGENTS.md": undefined });
	assert.equal(adopt(ts).status, 0);
	const tsText = read(ts, "AGENTS.md");
	assert.doesNotMatch(tsText, /eslint/i);
	// With the tool, its line stays.
	const linted = robloxTsProject({ "AGENTS.md": undefined });
	assert.equal(adopt(linted).status, 0);
	assert.match(read(linted, "AGENTS.md"), /applying the fixes ESLint can make/);
});

test("the skills are linked, as in a created game, and sync turns copies of them into the link", () => {
	const dir = rojoProject({ "AGENTS.md": undefined });
	assert.equal(adopt(dir, "--agents", "claude").status, 0);
	const skills = path.join(dir, ".claude", "skills");
	assert.ok(fs.lstatSync(skills).isSymbolicLink(), ".claude/skills is a link");
	assert.ok(fs.existsSync(path.join(dir, ".agents/skills/drive-studio/SKILL.md")));
	// What an earlier adopt left: a folder of copies.
	fs.rmSync(skills);
	fs.cpSync(path.join(dir, ".agents", "skills"), skills, { recursive: true });
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout);
	assert.match(run.stdout, /replaced \.claude\/skills/);
	assert.ok(fs.lstatSync(skills).isSymbolicLink());
	// Copies that differ are the user's: left alone, and said so.
	fs.rmSync(skills);
	fs.cpSync(path.join(dir, ".agents", "skills"), skills, { recursive: true });
	fs.appendFileSync(path.join(skills, "drive-studio", "SKILL.md"), "\nMine.\n");
	const kept = sync(dir);
	assert.match(kept.stdout, /differ from \.agents\/skills/);
	assert.ok(fs.lstatSync(skills).isDirectory() && !fs.lstatSync(skills).isSymbolicLink());
	assert.match(read(dir, ".claude/skills/drive-studio/SKILL.md"), /Mine\./);
	// A skills folder of the project's own is never replaced by adopt.
	const own = rojoProject({ ".claude/skills/mine/SKILL.md": "mine\n", "AGENTS.md": undefined });
	const result = JSON.parse(adopt(own, "--agents", "claude").stdout) as { notes: string[] };
	assert.equal(read(own, ".claude/skills/mine/SKILL.md"), "mine\n");
	assert.ok(!fs.lstatSync(path.join(own, ".claude", "skills")).isSymbolicLink());
	assert.ok(result.notes.some((note) => note.startsWith(".claude/skills is yours")));
});

test("a project adopted --tools-only with the thin kit is migrated by sync too", () => {
	const dir = rojoProject({
		"mise.toml":
			'[tools]\nnode = "24"\n"github:rojo-rbx/rojo" = "7.4.4"\n\n[settings]\nlocked = true\n\n[tasks.build]\nrun = ["rojo build default.project.json --output build/game.rbxl"]\n\n[tasks.check]\nrun = [\n\t"node .agents/scripts/check-pins.ts",\n\t"mise run --quiet build",\n\t"lune run tests",\n]\n',
		"package.json": JSON.stringify({
			name: "old-game",
			baseplate: { version: "0.2.0", language: "luau", adopted: "tools" },
		}),
		".agents/package.json": '{ "type": "module" }\n',
		".agents/scripts/check-pins.ts": "// old\n",
		".agents/scripts/tool-pins.ts": "// old\n",
		"AGENTS.md": undefined,
	});
	assert.ok(hasThinKit(dir), "check-pins.ts alone is the sign for a tools-only project");
	assert.equal(sync(dir, "--check").status, 1);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout);
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/scripts/check.ts")));
	assert.ok(!fs.existsSync(path.join(dir, ".agents/hooks")), "tools-only has no agent files");
	assert.equal(recordOf(dir).agents, undefined);
	const mise = read(dir, "mise.toml");
	assert.doesNotMatch(mise, /check-pins|\[tasks\.check\]/);
	assert.match(mise, /\[tasks\.project-check\][\s\S]*"lune run tests"/);
	assert.match(run.stdout, /\.agents\/scripts\/check-pins\.ts[^\n]*aren't used any more/);
	assert.ok(!hasThinKit(dir) || fs.existsSync(path.join(dir, ".baseplate/tooling")), "the kit is the full one now");
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("limitTsconfig leaves a tsconfig alone that limits its files through extends, and says when it can't tell", () => {
	const inherited = tempDir();
	fs.writeFileSync(
		path.join(inherited, "tsconfig.base.json"),
		'{ "compilerOptions": { "rootDir": "src" }, "include": ["src", "tests"] }',
	);
	fs.writeFileSync(path.join(inherited, "tsconfig.json"), '{ "extends": "./tsconfig.base.json" }\n');
	assert.deepEqual(limitTsconfig(inherited), { changed: false, missing: [] });
	assert.equal(read(inherited, "tsconfig.json"), '{ "extends": "./tsconfig.base.json" }\n');

	const packaged = tempDir();
	fs.mkdirSync(path.join(packaged, "node_modules/@scope/config"), { recursive: true });
	fs.writeFileSync(path.join(packaged, "node_modules/@scope/config/tsconfig.json"), '{ "files": ["src/index.ts"] }');
	fs.writeFileSync(path.join(packaged, "tsconfig.json"), '{ "extends": ["@scope/config"] }');
	assert.equal(limitTsconfig(packaged).changed, false, "an extended package's files stay");

	const missing = tempDir();
	fs.writeFileSync(path.join(missing, "tsconfig.json"), '{ "extends": "@not/installed" }');
	assert.deepEqual(limitTsconfig(missing), { changed: false, missing: ["@not/installed"] });

	const plain = tempDir();
	fs.writeFileSync(path.join(plain, "tsconfig.base.json"), '{ "compilerOptions": { "strict": true } }');
	fs.writeFileSync(
		path.join(plain, "tsconfig.json"),
		'{ "extends": "./tsconfig.base.json", "compilerOptions": { "rootDir": "lib" } }',
	);
	assert.equal(limitTsconfig(plain).changed, true, "nothing inherited limits it");
	assert.match(read(plain, "tsconfig.json"), /"include": \["lib"\]/);
});

test("adopt says that git add -A would sweep in work that isn't committed, and names Baseplate's files instead", () => {
	const repo = () => {
		const dir = rojoProject({ "AGENTS.md": undefined });
		const git = (...args: string[]) =>
			spawnSync("git", args, { cwd: dir, encoding: "utf8", env: { ...process.env, ...GIT_IDENTITY } });
		git("init", "-q");
		git("add", "-A");
		git("commit", "-qm", "init");
		return dir;
	};
	const clean = JSON.parse(adopt(repo()).stdout) as { dirtyTree: boolean; nextSteps: string[] };
	assert.equal(clean.dirtyTree, false);
	assert.ok(clean.nextSteps.some((step) => step.startsWith("git add -A")));

	const other = repo();
	fs.writeFileSync(path.join(other, "src", "init.server.luau"), "print('edited, not committed')\n");
	const dirty = JSON.parse(adopt(other).stdout) as { dirtyTree: boolean; nextSteps: string[]; warnings: string[] };
	assert.equal(dirty.dirtyTree, true);
	assert.ok(dirty.warnings.some((warning) => /`git add -A` would commit them with Baseplate's files/.test(warning)));
	assert.ok(!dirty.nextSteps.some((step) => step.includes("git add -A")));
	const add = dirty.nextSteps.find((step) => step.startsWith("git add ")) ?? "";
	assert.match(add, /\.baseplate .*mise\.toml .* && git commit/);
	assert.ok(!/package\.json/.test(add), "the project's package.json isn't Baseplate's to add");
	assert.ok(!/ src /.test(add), "the project's own folders aren't named");
});
