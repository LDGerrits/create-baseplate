import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { type Files, mergeText, planSync } from "../src/domain/agent-files/agent-files.ts";
import { needGames, recordOf, saveRecord, test } from "./helpers.ts";

const plan = (base: Files, ours: Files, theirs: Files) => planSync(base, ours, theirs, mergeText);

test("takes the template's change to a file the game left alone", () => {
	const result = plan({ a: "old\n" }, { a: "old\n" }, { a: "new\n" });
	assert.deepEqual(result.write, { a: "new\n" });
	assert.deepEqual(result.base, { a: "new\n" });
	assert.deepEqual(result.conflicts, []);
});

test("keeps the game's change to a file the template left alone", () => {
	const result = plan({ a: "old\n" }, { a: "mine\n" }, { a: "old\n" });
	assert.deepEqual(result.write, {});
	assert.deepEqual(result.base, { a: "old\n" });
});

test("merges changes to different lines of the same file", () => {
	const base = { a: "one\ntwo\nthree\nfour\nfive\n" };
	const ours = { a: "one\ntwo\nthree\nfour\nfive\nmy own rule\n" };
	const theirs = { a: "ONE\ntwo\nthree\nfour\nfive\n" };
	const result = plan(base, ours, theirs);
	assert.deepEqual(result.write, { a: "ONE\ntwo\nthree\nfour\nfive\nmy own rule\n" });
	assert.deepEqual(result.base, theirs);
	assert.deepEqual(result.conflicts, []);
});

test("leaves a clash to a person: the game's file stays, the template's goes beside it", () => {
	const result = plan({ a: "old\n" }, { a: "mine\n" }, { a: "new\n" });
	assert.deepEqual(result.write, { "a.baseplate-new": "new\n" });
	assert.deepEqual(result.conflicts, ["a"]);
	assert.deepEqual(result.base, { a: "new\n" }, "a person's merge of the two is kept next time");
	assert.deepEqual(plan(result.base, { a: "merged\n" }, { a: "new\n" }).write, {});
});

test("adds a file the template added, and keeps a game's file of the same name apart", () => {
	assert.deepEqual(plan({}, {}, { a: "new\n" }).write, { a: "new\n" });
	const clash = plan({}, { a: "mine\n" }, { a: "new\n" });
	assert.deepEqual(clash.write, { "a.baseplate-new": "new\n" });
	assert.deepEqual(clash.conflicts, ["a"]);
	assert.deepEqual(plan({}, { a: "same\n" }, { a: "same\n" }).base, { a: "same\n" });
});

test("deletes a file the template dropped, unless the game changed it", () => {
	const dropped = plan({ a: "old\n" }, { a: "old\n" }, {});
	assert.deepEqual(dropped.remove, ["a"]);
	assert.deepEqual(dropped.base, {});
	const changed = plan({ a: "old\n" }, { a: "mine\n" }, {});
	assert.deepEqual(changed.remove, []);
	assert.deepEqual(changed.base, {}, "the game's own file from now on");
});

test("doesn't bring back a file the game deleted", () => {
	const result = plan({ a: "old\n" }, {}, { a: "new\n" });
	assert.deepEqual(result.write, {});
	assert.deepEqual(result.base, { a: "new\n" }, "remembered, so the next update doesn't add it either");
});

test("refreshes an earlier clash no one merged, and drops it once the files agree", () => {
	const stale = planSync({ a: "t1\n" }, { a: "mine\n" }, { a: "t2\n" }, () => undefined, ["a"]);
	assert.equal(stale.write["a.baseplate-new"], "t2\n");
	assert.deepEqual(stale.conflicts, ["a"]);
	const settled = planSync({ a: "t1\n" }, { a: "t2\n" }, { a: "t2\n" }, mergeText, ["a"]);
	assert.deepEqual(settled.remove, ["a.baseplate-new"]);
	assert.deepEqual(settled.conflicts, []);
});

const CLI = path.resolve(import.meta.dirname, "../dist/index.js");
const BASE = ".baseplate/agent-files.json";

const temps: string[] = [];
after(() => {
	for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});
const createGame = (...args: string[]) => {
	needGames();
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-sync-"));
	temps.push(cwd);
	const run = spawnSync("node", [CLI, "game", "--json", "--no-install", "--no-git", "--agents", "all", ...args], {
		cwd,
		encoding: "utf8",
	});
	assert.equal(run.status, 0, run.stderr);
	return path.join(cwd, "game");
};
const sync = (dir: string, ...args: string[]) =>
	spawnSync("node", [CLI, "sync", ...args], { cwd: dir, encoding: "utf8" });
const readBase = (dir: string) =>
	JSON.parse(fs.readFileSync(path.join(dir, BASE), "utf8")) as { version: string; files: Files };

test("a new game records its agent files as the template made them", () => {
	const dir = createGame("--places", "multi");
	const { version, files } = readBase(dir);
	const cli = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../package.json"), "utf8"));
	assert.equal(version, cli.version);
	assert.equal(files["AGENTS.md"], fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"));
	assert.ok(files[".agents/skills/write-tests/SKILL.md"]);
	assert.ok(files[".claude/settings.json"]);
	assert.equal(files[".claude/CLAUDE.md"], "@../AGENTS.md\n", "Claude Code reads AGENTS.md from beside .claude");
	assert.ok(!fs.existsSync(path.join(dir, "CLAUDE.md")));
	assert.ok(!Object.keys(files).some((file) => file.startsWith("src/") || file.startsWith("projects/")));
	assert.ok(!(".claude/skills" in files), "the link isn't a file");
	assert.match(
		fs.readFileSync(path.join(dir, ".baseplate/.ignore"), "utf8"),
		/^agent-files\.json$/m,
		"searches skip the record",
	);
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/docs/topics.json")), "this version's docs, for mise run doc");
	const check = sync(dir, "--check");
	assert.equal(check.status, 0, check.stdout + check.stderr);
});

test("a Luau game keeps the Luau template's agent files", () => {
	const dir = createGame("--language", "luau");
	const { files } = readBase(dir);
	assert.ok(files[".claude/plugins/luau/.claude-plugin/plugin.json"], "the Luau language server");
	assert.ok(!files[".claude/plugins/roblox-ts/.claude-plugin/plugin.json"]);
	assert.match(files["AGENTS.md"] ?? "", /A Roblox game in Luau/);
	const check = sync(dir, "--check");
	assert.equal(check.status, 0, check.stdout + check.stderr);
});

test("a partially managed game's sync doesn't bring back the world's files", () => {
	for (const language of ["typescript", "luau"]) {
		const dir = createGame("--language", language, "--managed", "partial");
		const { files } = readBase(dir);
		assert.match(files[".agents/skills/edit-world/SKILL.md"] ?? "", /in the user's place in Studio/);
		assert.doesNotMatch(files["AGENTS.md"] ?? "", /mise run publish/);
		fs.rmSync(path.join(dir, BASE));
		const run = sync(dir);
		assert.equal(run.status, 0, run.stdout + run.stderr);
		assert.doesNotMatch(
			fs.readFileSync(path.join(dir, ".agents/skills/edit-world/SKILL.md"), "utf8"),
			/syncback/,
			`${language}: edit-world stays the Studio one`,
		);
		assert.ok(!fs.existsSync(path.join(dir, "world")));
		const check = sync(dir, "--check");
		assert.equal(check.status, 0, check.stdout + check.stderr);
	}
});

test("a game made before the managed question syncs as fully managed", () => {
	const dir = createGame("--managed", "full");
	const pkg = recordOf(dir);
	delete pkg.addOns.managed;
	saveRecord(dir, pkg);
	fs.rmSync(path.join(dir, BASE));
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(fs.existsSync(path.join(dir, ".agents/skills/edit-world/SKILL.md")), "the world's skill stays");
	assert.equal(sync(dir, "--check").status, 0);
});

test("a game made before the layout question keeps Rogen's layout when it syncs", () => {
	for (const language of ["luau", "typescript"]) {
		const dir = createGame("--language", language, "--layout", "rogen");
		const pkg = recordOf(dir);
		assert.equal(pkg.addOns.layout, "rogen");
		delete pkg.addOns.layout;
		saveRecord(dir, pkg);
		const run = sync(dir);
		assert.equal(run.status, 0, run.stdout + run.stderr);
		assert.equal(sync(dir, "--check").status, 0, language);
		assert.match(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), /rogen where/, "Rogen's notes stay");
		assert.ok(fs.existsSync(path.join(dir, "default.rogen.json")), "its config stays");
	}
});

test("a game made before the language question syncs as TypeScript", () => {
	const dir = createGame("--language", "typescript");
	const pkg = recordOf(dir);
	assert.equal(pkg.language, "typescript");
	delete pkg.language;
	saveRecord(dir, pkg);
	const check = sync(dir, "--check");
	assert.equal(check.status, 0, check.stdout + check.stderr);
});

test("refuses to sync a game whose add-on this version doesn't have, rather than drop its agent files", () => {
	const dir = createGame("--language", "typescript");
	const pkg = recordOf(dir);
	pkg.addOns = { ...pkg.addOns, state: "zustand" };
	saveRecord(dir, pkg);
	const before = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
	const run = sync(dir);
	assert.equal(run.status, 1);
	assert.match(run.stdout, /--state zustand isn't a TypeScript choice/);
	assert.equal(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), before, "nothing changed");
});

test("syncs a game that answered none to a question this version dropped", () => {
	const dir = createGame("--language", "luau");
	const pkg = recordOf(dir);
	pkg.addOns = { ...pkg.addOns, release: "none" };
	saveRecord(dir, pkg);
	const check = sync(dir, "--check");
	assert.equal(check.status, 0, check.stdout + check.stderr);
});

test("syncs a game made when components were entities, under their new name", () => {
	const dir = createGame("--language", "typescript", "--components", "flamework");
	const pkg = recordOf(dir);
	const { components: _, ...rest } = pkg.addOns;
	pkg.addOns = { ...rest, entities: "components" };
	saveRecord(dir, pkg);
	const check = sync(dir, "--check");
	assert.equal(check.status, 0, check.stdout + check.stderr);
});

test("moves an older game's CLAUDE.md into .claude, unless the game changed it", () => {
	for (const edited of [false, true]) {
		const dir = createGame();
		const base = readBase(dir);
		const old = "@AGENTS.md\n";
		base.files["CLAUDE.md"] = old;
		delete base.files[".claude/CLAUDE.md"];
		fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
		fs.writeFileSync(path.join(dir, "CLAUDE.md"), edited ? `${old}Our notes.\n` : old);
		fs.rmSync(path.join(dir, ".claude/CLAUDE.md"));
		const run = sync(dir);
		assert.equal(run.status, 0, run.stdout + run.stderr);
		assert.equal(fs.readFileSync(path.join(dir, ".claude/CLAUDE.md"), "utf8"), "@../AGENTS.md\n");
		assert.equal(fs.existsSync(path.join(dir, "CLAUDE.md")), edited, edited ? "the game's own" : "dropped");
	}
});

test("updates a game's agent files from an older template, keeping its own edits", () => {
	const dir = createGame("--state", "charm");
	const base = readBase(dir);
	const skill = ".agents/skills/write-tests/SKILL.md";
	const current = base.files[skill] ?? "";
	const older = current.replace("# ", "# Old ");
	base.files[skill] = older;
	base.files[".agents/skills/gone/SKILL.md"] = "dropped\n";
	base.version = "0.0.1";
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	fs.writeFileSync(path.join(dir, skill), older);
	fs.mkdirSync(path.join(dir, ".agents/skills/gone"));
	fs.writeFileSync(path.join(dir, ".agents/skills/gone/SKILL.md"), "dropped\n");
	fs.appendFileSync(path.join(dir, "AGENTS.md"), "\n## House rules\n\nOne of ours.\n");

	assert.equal(sync(dir, "--check").status, 1, "out of date");
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.equal(fs.readFileSync(path.join(dir, skill), "utf8"), current);
	assert.ok(!fs.existsSync(path.join(dir, ".agents/skills/gone")), "dropped, and its folder with it");
	assert.match(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), /## House rules\n\nOne of ours\.\n$/);
	assert.match(run.stdout, /write-tests\/SKILL\.md/);
	assert.notEqual(readBase(dir).version, "0.0.1");
	assert.equal(sync(dir, "--check").status, 0, "up to date now");
});

test("keeps a new hook executable, and leaves an agent's worktree inside the game alone", () => {
	const dir = createGame();
	const base = readBase(dir);
	const hook = ".agents/hooks/run";
	delete base.files[hook];
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	fs.rmSync(path.join(dir, hook));
	const worktree = path.join(dir, ".claude/worktrees/feature");
	fs.mkdirSync(worktree, { recursive: true });
	fs.writeFileSync(path.join(worktree, ".git"), "gitdir: elsewhere\n");
	fs.mkdirSync(path.join(worktree, ".agents"));
	fs.writeFileSync(path.join(worktree, "AGENTS.md.baseplate-new"), "theirs\n");

	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok((fs.statSync(path.join(dir, hook)).mode & 0o111) !== 0, "still executable");
	assert.ok(!(".claude/worktrees/feature/AGENTS.md" in readBase(dir).files));
});

test("creates a game in a folder named sync only when written ./sync", () => {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-sync-"));
	temps.push(cwd);
	const bare = spawnSync("node", [CLI, "sync"], { cwd, encoding: "utf8" });
	assert.equal(bare.status, 1, "outside a game, sync says there's none");
	assert.ok(!fs.existsSync(path.join(cwd, "sync")));
	const run = spawnSync("node", [CLI, "./sync", "--json", "--no-install", "--no-git"], { cwd, encoding: "utf8" });
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(fs.existsSync(path.join(cwd, "sync", "AGENTS.md")));
});

test("stops on a clash, leaving the template's version beside the game's", () => {
	const dir = createGame("--managed", "full");
	const base = readBase(dir);
	const file = ".agents/skills/edit-world/SKILL.md";
	const current = base.files[file] ?? "";
	const firstLine = current.split("\n")[0] ?? "";
	base.files[file] = current.replace(firstLine, `${firstLine} (old)`);
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	fs.writeFileSync(path.join(dir, file), current.replace(firstLine, `${firstLine} (ours)`));

	const run = sync(dir);
	assert.equal(run.status, 1);
	assert.match(run.stdout, /edit-world\/SKILL\.md/);
	assert.equal(fs.readFileSync(path.join(dir, `${file}.baseplate-new`), "utf8"), current);
	assert.equal(sync(dir, "--check").status, 1, "the clash stays until a person settles it");
});

test("replaces the tooling whole, whatever was changed in it, and --check names it", () => {
	const dir = createGame();
	const check = path.join(dir, ".baseplate/tooling/scripts/check.ts");
	const original = fs.readFileSync(check, "utf8");
	fs.writeFileSync(check, `${original}\n// changed by hand\n`);
	fs.writeFileSync(path.join(dir, ".baseplate/tooling/scripts/extra.ts"), "export {};\n");
	const stale = spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" });
	assert.equal(stale.status, 1);
	assert.match(
		stale.stdout,
		/\.baseplate\/tooling isn't create-baseplate .*'s: run create-baseplate sync, which replaces it/,
	);
	const run = spawnSync("node", [CLI, "sync"], { cwd: dir, encoding: "utf8" });
	assert.equal(run.status, 0, run.stdout);
	assert.equal(fs.readFileSync(check, "utf8"), original);
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/scripts/extra.ts")));
	assert.equal(spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" }).status, 0);
});

test("refuses a game whose tooling is still in scripts/, rather than break its check", () => {
	const dir = createGame();
	fs.rmSync(path.join(dir, ".baseplate/tooling"), { recursive: true });
	fs.mkdirSync(path.join(dir, "scripts"));
	fs.writeFileSync(path.join(dir, "scripts/check.ts"), "");
	const run = spawnSync("node", [CLI, "sync"], { cwd: dir, encoding: "utf8" });
	assert.equal(run.status, 1);
	assert.match(run.stdout, /keeps its tooling in scripts\/ .* sync can't update it/);
	assert.ok(fs.existsSync(path.join(dir, "scripts/check.ts")), "nothing touched");
});

/** A game's mise.toml as it was when the kit's tasks lived in it: the tasks of tasks.toml, headed `[tasks.<name>]`. */
function withTasksInMise(dir: string, change: (tasks: string) => string = (tasks) => tasks) {
	const mise = path.join(dir, "mise.toml");
	const tasks = fs.readFileSync(path.join(dir, ".baseplate/tooling/tasks.toml"), "utf8");
	const own = change(tasks.slice(tasks.indexOf("\n[") + 1)).replace(/^\[(.*)\]$/gm, "[tasks.$1]");
	const head = fs.readFileSync(mise, "utf8");
	fs.writeFileSync(mise, `${head.slice(0, head.indexOf("[task_config]"))}${own}`);
}

test("moves the kit's tasks out of an older game's mise.toml, and --check names it", () => {
	const dir = createGame("--assets", "asphalt");
	const current = fs.readFileSync(path.join(dir, "mise.toml"), "utf8");
	withTasksInMise(dir);
	const stale = sync(dir, "--check");
	assert.equal(stale.status, 1);
	assert.match(stale.stdout, /mise\.toml still holds Baseplate's tasks/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout);
	assert.equal(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"), current);
	assert.equal(sync(dir, "--check").status, 0);
});

test("keeps a task the game changed in mise.toml, which takes precedence over the kit's", () => {
	const dir = createGame();
	withTasksInMise(dir, (tasks) =>
		tasks.replace('run = "node .baseplate/tooling/scripts/check.ts"', 'run = "echo mine"'),
	);
	assert.equal(sync(dir).status, 0);
	const mise = fs.readFileSync(path.join(dir, "mise.toml"), "utf8");
	assert.match(mise, /^\[task_config\]$/m);
	assert.match(mise, /^\[tasks\.check\]$/m, "its own check stays");
	assert.match(mise, /run = "echo mine"/);
	assert.doesNotMatch(mise, /^\[tasks\.deps\]$/m, "the tasks it left alone are the kit's now");
	assert.ok(mise.indexOf("[task_config]") < mise.indexOf("[tasks.check]"));
});

test("takes a kit file back out when the game no longer qualifies for it", () => {
	const dir = createGame("--managed", "full");
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/scripts/world-session.ts")));
	const pkg = recordOf(dir);
	pkg.addOns.managed = "partial";
	saveRecord(dir, pkg);
	assert.equal(sync(dir).status, 0);
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/scripts/world-session.ts")));
	assert.doesNotMatch(fs.readFileSync(path.join(dir, ".baseplate/tooling/tasks.toml"), "utf8"), /^\[sync\]$/m);
});

/**
 * Plays a game made before the kit's packages moved into .baseplate/tooling: its record in package.json,
 * the kit's packages beside the game's own, a tsconfig.node.json, configs that import the kit's packages
 * and a mise.toml that looks for them at the root.
 */
function playOldLayout(dir: string, language: "luau" | "typescript") {
	const record = recordOf(dir);
	fs.rmSync(path.join(dir, ".baseplate/project.json"));
	const tooling = JSON.parse(fs.readFileSync(path.join(dir, ".baseplate/tooling/package.json"), "utf8")) as {
		devDependencies: Record<string, string>;
	};
	const { name, ...block } = record;
	const file = path.join(dir, "package.json");
	const own = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { name, private: true, type: "module" };
	own.devDependencies = { ...own.devDependencies, ...tooling.devDependencies };
	fs.writeFileSync(file, `${JSON.stringify({ ...own, baseplate: block }, undefined, "\t")}\n`);
	fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
	fs.mkdirSync(path.join(dir, "node_modules/rbx-forge"), { recursive: true });
	fs.writeFileSync(
		path.join(dir, "tsconfig.node.json"),
		"{\n\t// The project's Node tooling: scripts, agent hooks and config files.\n}\n",
	);
	if (language === "luau") {
		fs.writeFileSync(
			path.join(dir, "tsconfig.json"),
			'{\n\t// Editors type a file with the nearest tsconfig.json.\n\t"files": [],\n\t"references": [{ "path": "./tsconfig.node.json" }]\n}\n',
		);
		fs.writeFileSync(
			path.join(dir, "pnpm-workspace.yaml"),
			'# Two weeks, in minutes.\nminimumReleaseAge: 20160\nminimumReleaseAgeExclude:\n  - rbx-forge\n  - "@rbx-forge/*"\n  - "@ldgerrits/rogen"\n',
		);
	} else {
		const tsconfig = path.join(dir, "tsconfig.json");
		fs.writeFileSync(
			tsconfig,
			fs
				.readFileSync(tsconfig, "utf8")
				.replace(
					'"include": ["src"]\n',
					'"include": ["src"],\n\t// The Node tooling and config files, so editors type them with tsconfig.node.json.\n\t"references": [{ "path": "./tsconfig.node.json" }]\n',
				),
		);
		fs.appendFileSync(
			path.join(dir, "pnpm-workspace.yaml"),
			'minimumReleaseAgeExclude:\n  - rbx-forge\n  - "@rbx-forge/*"\n  - "@ldgerrits/rogen"\n',
		);
	}
	const config = path.join(dir, "rbx-forge.config.ts");
	fs.writeFileSync(
		config,
		fs
			.readFileSync(config, "utf8")
			.replace(/import type \{ ForgeConfig \} from "rbx-forge";/, 'import { defineConfig } from "rbx-forge";')
			.replace(/\/\/ Type only: .*\nexport default \{/, "export default defineConfig({")
			.replace(/\} satisfies ForgeConfig;\n$/, "});\n"),
	);
	const mise = path.join(dir, "mise.toml");
	fs.writeFileSync(
		mise,
		fs
			.readFileSync(mise, "utf8")
			.replace(/^_\.path = \[[^\]]*\]/m, '_.path = ["{{config_root}}/node_modules/.bin"]')
			.replace(
				/^NODE_COMPILE_CACHE = .*$/m,
				'NODE_COMPILE_CACHE = "{{config_root}}/node_modules/.cache/node-compile-cache"',
			),
	);
	const ignore = path.join(dir, ".gitignore");
	fs.writeFileSync(ignore, fs.readFileSync(ignore, "utf8").replace("/.baseplate/tooling/**/node_modules\n", ""));
}

test("a Luau game from before the kit's packages moved loses its package.json and root node_modules, and keeps working", () => {
	const dir = createGame("--language", "luau", "--layout", "rogen");
	playOldLayout(dir, "luau");
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stdout, /moves them/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	for (const gone of [
		"package.json",
		"pnpm-lock.yaml",
		"pnpm-workspace.yaml",
		"tsconfig.json",
		"tsconfig.node.json",
		"node_modules",
	]) {
		assert.ok(!fs.existsSync(path.join(dir, gone)), `${gone} is gone`);
	}
	assert.equal(recordOf(dir).language, "luau");
	assert.equal(recordOf(dir).name, "game");
	const forge = fs.readFileSync(path.join(dir, "rbx-forge.config.ts"), "utf8");
	assert.match(forge, /^import type \{ ForgeConfig \} from "rbx-forge";/);
	assert.match(forge, /\} satisfies ForgeConfig;\n$/);
	const mise = fs.readFileSync(path.join(dir, "mise.toml"), "utf8");
	for (const bin of ["node_modules", "packages/rogen/node_modules", "packages/starter/node_modules"]) {
		assert.ok(mise.includes(`\t"{{config_root}}/.baseplate/tooling/${bin}/.bin",\n`), `${bin} is on the path`);
	}
	assert.doesNotMatch(mise, /packages\/biome/);
	assert.match(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), /^\/\.baseplate\/tooling\/\*\*\/node_modules$/m);
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/pnpm-lock.yaml")));
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("a TypeScript game from before the kit's packages moved keeps its own packages, and loses the kit's", () => {
	const dir = createGame("--language", "typescript", "--layout", "rogen");
	const own = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
	playOldLayout(dir, "typescript");
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
	assert.equal(pkg.baseplate, undefined, "the record left it");
	assert.deepEqual(pkg.devDependencies, own.devDependencies, "the game's own packages are as they were");
	assert.deepEqual(pkg.dependencies, own.dependencies);
	assert.ok(!fs.existsSync(path.join(dir, "tsconfig.node.json")));
	assert.doesNotMatch(fs.readFileSync(path.join(dir, "tsconfig.json"), "utf8"), /tsconfig\.node/);
	assert.doesNotMatch(fs.readFileSync(path.join(dir, "pnpm-workspace.yaml"), "utf8"), /rbx-forge|rogen/);
	assert.match(
		fs.readFileSync(path.join(dir, "mise.toml"), "utf8"),
		/^_\.path = \[\n\t"\{\{config_root\}\}\/node_modules\/\.bin",\n\t"\{\{config_root\}\}\/\.baseplate\/tooling\/node_modules\/\.bin",/m,
	);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

/** Plays a game made while Biome was an npm package of the tooling: its schema and editor path, no pin, no lock entry. */
function playNpmBiome(
	dir: string,
	bin = "tooling/packages/biome/node_modules/.bin/biome",
	schema = "./.baseplate/tooling/packages/biome/node_modules/@biomejs/biome",
) {
	const edit = (file: string, change: (text: string) => string) => {
		const at = path.join(dir, file);
		fs.writeFileSync(at, change(fs.readFileSync(at, "utf8")));
	};
	edit("biome.json", (text) => text.replace(/"\$schema": "[^"]*"/, `"$schema": "${schema}/configuration_schema.json"`));
	edit(".vscode/settings.json", (text) =>
		text.replace(/"biome\.lsp\.bin": \{[\s\S]*?\n\t\},/, `"biome.lsp.bin": "\${workspaceFolder}/.baseplate/${bin}",`),
	);
	edit("mise.toml", (text) =>
		text
			.replace(/^(# [^\n]*\n)?"aqua:biomejs\/biome" = "[^"]*"\n/m, "")
			.replace(
				/^(\t"[^"]*\/tooling\/node_modules\/\.bin",\n)/m,
				`$1\t"{{config_root}}/.baseplate/tooling/packages/biome/node_modules/.bin",\n`,
			),
	);
	edit("mise.lock", (text) => text.replace(/\[\[tools\."aqua:biomejs\/biome"\]\][\s\S]*?(?=\n\[\[tools\.)/, ""));
	edit(".github/renovate.json", (text) =>
		text.replace(/\t\t\{\n\t\t\t"description": "Biome's tags[\s\S]*?\n\t\t\},\n/, ""),
	);
	fs.mkdirSync(path.join(dir, ".baseplate/tooling/packages/biome"), { recursive: true });
	fs.writeFileSync(path.join(dir, ".baseplate/tooling/packages/biome/package.json"), "{}\n");
}

/** Plays a game made while the kit's packages were all in .baseplate/tooling's one node_modules. */
function playOneFolder(dir: string) {
	const mise = path.join(dir, "mise.toml");
	fs.writeFileSync(
		mise,
		fs
			.readFileSync(mise, "utf8")
			.replace(/^_\.path = \[[^\]]*\]/m, '_.path = ["{{config_root}}/.baseplate/tooling/node_modules/.bin"]'),
	);
	for (const [file, from, to] of [
		[".gitignore", "/.baseplate/tooling/**/node_modules", "/.baseplate/tooling/node_modules"],
		[".styluaignore", "/.baseplate/tooling/**/node_modules", "/.baseplate/tooling/node_modules"],
	] as const) {
		const at = path.join(dir, file);
		fs.writeFileSync(at, fs.readFileSync(at, "utf8").replace(from, to));
	}
	playNpmBiome(dir, "tooling/node_modules/.bin/biome", "./.baseplate/tooling/node_modules/@biomejs/biome");
	fs.rmSync(path.join(dir, ".baseplate/tooling/packages"), { recursive: true });
	fs.writeFileSync(path.join(dir, ".baseplate/tooling/package.json"), '{ "name": "baseplate-tooling" }\n');
}

test("a game whose kit packages were in one folder moves to the groups: the path, the ignore lines and Biome's paths", () => {
	const dir = createGame("--language", "luau", "--layout", "rogen");
	playOneFolder(dir);
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stdout, /moves them/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(run.stdout, /Its packages changed: run `mise run install`/);
	const mise = fs.readFileSync(path.join(dir, "mise.toml"), "utf8");
	for (const group of ["rogen", "starter"]) {
		assert.ok(mise.includes(`\t"{{config_root}}/.baseplate/tooling/packages/${group}/node_modules/.bin",\n`), group);
		assert.ok(fs.existsSync(path.join(dir, `.baseplate/tooling/packages/${group}/package.json`)), group);
	}
	for (const ignored of [".gitignore", ".styluaignore"]) {
		assert.match(
			fs.readFileSync(path.join(dir, ignored), "utf8"),
			/^\/\.baseplate\/tooling\/\*\*\/node_modules$/m,
			ignored,
		);
	}
	assert.doesNotMatch(mise, /packages\/biome/);
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/packages/biome")));
	assert.match(mise, /^"aqua:biomejs\/biome" = /m);
	assert.match(fs.readFileSync(path.join(dir, "mise.lock"), "utf8"), /^\[\[tools\."aqua:biomejs\/biome"\]\]$/m);
	assert.match(fs.readFileSync(path.join(dir, "biome.json"), "utf8"), /"\$schema": "https:\/\/biomejs\.dev\/schemas\//);
	assert.match(fs.readFileSync(path.join(dir, ".vscode/settings.json"), "utf8"), /"biome\.lsp\.bin": \{/);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("a game whose Biome was an npm package gets it from mise: the pin and its lock, the schema and the editor's path", () => {
	for (const language of ["luau", "typescript"]) {
		const dir = createGame("--language", language, "--layout", "rogen");
		const lock = fs.readFileSync(path.join(dir, "mise.lock"), "utf8");
		playNpmBiome(dir);
		const check = sync(dir, "--check");
		assert.equal(check.status, 1, language);
		assert.match(check.stdout, /moves them/);
		const run = sync(dir);
		assert.equal(run.status, 0, run.stdout + run.stderr);
		assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/packages/biome")), language);
		const mise = fs.readFileSync(path.join(dir, "mise.toml"), "utf8");
		assert.doesNotMatch(mise, /packages\/biome/);
		assert.match(mise, /^"aqua:biomejs\/biome" = "/m);
		assert.equal(fs.readFileSync(path.join(dir, "mise.lock"), "utf8"), lock, "the lock is as the template locks it");
		assert.match(
			fs.readFileSync(path.join(dir, "biome.json"), "utf8"),
			/"\$schema": "https:\/\/biomejs\.dev\/schemas\/latest\/schema\.json"/,
		);
		assert.match(fs.readFileSync(path.join(dir, ".vscode/settings.json"), "utf8"), /shims\/biome/);
		assert.match(
			fs.readFileSync(path.join(dir, ".github/renovate.json"), "utf8"),
			/"matchPackageNames": \["biomejs\/biome"\]/,
		);
		assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
	}
});

test("sync leaves a schema and an editor path of the game's own where Biome moved to mise", () => {
	const dir = createGame("--language", "luau", "--layout", "rogen");
	playNpmBiome(dir);
	const own = '"$schema": "./my-schema.json"';
	const biome = path.join(dir, "biome.json");
	fs.writeFileSync(biome, fs.readFileSync(biome, "utf8").replace(/"\$schema": "[^"]*"/, own));
	const settings = path.join(dir, ".vscode/settings.json");
	fs.writeFileSync(
		settings,
		fs.readFileSync(settings, "utf8").replace(/"biome\.lsp\.bin": "[^"]*"/, '"biome.lsp.bin": "/opt/biome"'),
	);
	assert.equal(sync(dir).status, 0);
	assert.ok(fs.readFileSync(biome, "utf8").includes(own));
	assert.ok(fs.readFileSync(settings, "utf8").includes('"/opt/biome"'));
});

test("sync adds a group's binaries to the path when the project comes to have the group", () => {
	const dir = createGame("--language", "luau", "--start", "empty");
	assert.doesNotMatch(
		fs.readFileSync(path.join(dir, "mise.toml"), "utf8"),
		/packages\//,
		"an empty project has no groups",
	);
	fs.writeFileSync(path.join(dir, "default.rogen.json"), "{}\n");
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stdout, /_\.path lacks the binaries/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/packages/rogen/package.json")));
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/packages/starter")));
	const mise = fs.readFileSync(path.join(dir, "mise.toml"), "utf8");
	assert.ok(mise.includes('\t"{{config_root}}/.baseplate/tooling/packages/rogen/node_modules/.bin",\n'));
	assert.doesNotMatch(mise, /packages\/starter/);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("sync pins and locks Biome when the project comes to have a biome.json", () => {
	const dir = createGame("--language", "luau", "--start", "empty");
	assert.doesNotMatch(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"), /biome/);
	fs.writeFileSync(path.join(dir, "biome.json"), "{}\n");
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stdout, /lacks Biome/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"), /^"aqua:biomejs\/biome" = "\d/m);
	const lock = fs.readFileSync(path.join(dir, "mise.lock"), "utf8");
	assert.match(lock, /^\[tools\."aqua:biomejs\/biome"\."platforms\.windows-x64"\]$/m);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("sync replaces the tooling and leaves what is installed in it", () => {
	const dir = createGame("--language", "luau");
	const installed = path.join(dir, ".baseplate/tooling/node_modules/.cache/probe");
	fs.mkdirSync(path.dirname(installed), { recursive: true });
	fs.writeFileSync(installed, "kept");
	fs.appendFileSync(path.join(dir, ".baseplate/tooling/scripts/check.ts"), "// edited\n");
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout);
	assert.match(run.stdout, /replaced \.baseplate\/tooling/);
	assert.doesNotMatch(fs.readFileSync(path.join(dir, ".baseplate/tooling/scripts/check.ts"), "utf8"), /edited/);
	assert.equal(fs.readFileSync(installed, "utf8"), "kept");
	assert.equal(sync(dir, "--check").status, 0, "what is installed isn't the tooling's");
});

test("sync sets the tools the tooling runs back to the versions it was built for, with their lock", () => {
	const dir = createGame("--language", "luau");
	const kitTools = JSON.parse(fs.readFileSync(path.join(dir, ".baseplate/tooling/kit-tools.json"), "utf8"));
	const ree = "github:Anime-Vanguards/roblox-engine-emulator";
	const built = kitTools[ree] as string;
	assert.match(built, /^\d+\.\d+\.\d+$/);
	const mise = path.join(dir, "mise.toml");
	const lock = path.join(dir, "mise.lock");
	const original = { mise: fs.readFileSync(mise, "utf8"), lock: fs.readFileSync(lock, "utf8") };
	fs.writeFileSync(mise, original.mise.replace(`"${ree}" = { version = "${built}"`, `"${ree}" = { version = "99.0.0"`));
	fs.writeFileSync(
		lock,
		original.lock.replace(`version = "${built}"\nbackend = "${ree}"`, `version = "99.0.0"\nbackend = "${ree}"`),
	);
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stdout, /roblox-engine-emulator.*99\.0\.0.*run create-baseplate sync/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(run.stdout, new RegExp(`roblox-engine-emulator.*99\\.0\\.0.*${built.replaceAll(".", "\\.")}`));
	assert.equal(fs.readFileSync(mise, "utf8"), original.mise);
	assert.equal(fs.readFileSync(lock, "utf8"), original.lock);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("sync leaves the tools of a project that existed before Baseplate as the project pins them", () => {
	const dir = createGame("--language", "luau", "--start", "empty");
	saveRecord(dir, { ...recordOf(dir), adopted: "agents" });
	const mise = path.join(dir, "mise.toml");
	const text = fs
		.readFileSync(mise, "utf8")
		.replace(/^"github:rojo-rbx\/rojo" = "[^"]+"$/m, '"github:rojo-rbx/rojo" = "7.4.4"');
	fs.writeFileSync(mise, text);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.equal(fs.readFileSync(mise, "utf8"), text);
});

test("sync locks a tool the tooling runs that the game's lock left out", () => {
	const dir = createGame("--language", "luau");
	const lock = path.join(dir, "mise.lock");
	const original = fs.readFileSync(lock, "utf8");
	fs.writeFileSync(
		lock,
		original.replace(/\[\[tools\."github:kennethloeffler\/rbx-merge"\]\][\s\S]*?(?=\n\[\[tools\.)/, ""),
	);
	assert.notEqual(fs.readFileSync(lock, "utf8"), original);
	assert.equal(sync(dir, "--check").status, 1);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.equal(fs.readFileSync(lock, "utf8"), original);
});

test("sync keeps Biome's new lock entry when it also moves a tool the tooling runs", () => {
	const dir = createGame("--language", "luau", "--start", "empty");
	fs.writeFileSync(path.join(dir, "biome.json"), "{}\n");
	const mise = path.join(dir, "mise.toml");
	fs.writeFileSync(mise, fs.readFileSync(mise, "utf8").replace(/^("github:rojo-rbx\/rojo" = )"[^"]+"$/m, '$1"7.0.0"'));
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	const lock = fs.readFileSync(path.join(dir, "mise.lock"), "utf8");
	assert.match(lock, /^\[\[tools\."aqua:biomejs\/biome"\]\]$/m);
	assert.match(fs.readFileSync(mise, "utf8"), /^"github:rojo-rbx\/rojo" = "7\.7\.1"$/m);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("sync turns off a game's Renovate updates of the tools the tooling runs, in place of its rules for them", () => {
	const dir = createGame("--language", "typescript");
	const file = path.join(dir, ".github/renovate.json");
	const now = fs.readFileSync(file, "utf8");
	const rule = /,\n\t\t\{\n\t\t\t"description": "The tools Baseplate's tooling runs[\s\S]*?\n\t\t\}(?=\n)/.exec(
		now,
	)?.[0];
	assert.ok(rule !== undefined);
	const old = now.replace(
		rule,
		`,
		{
			"description": "Never merged without a person: a Rojo update needs a check that CI can't make, that rbx-forge supports its Studio plugin",
			"matchPackageNames": ["rojo-rbx/rojo", "github:rojo-rbx/rojo"],
			"automerge": false
		},
		{
			"description": "ree, rur and ror (Anime-Vanguards' engine emulator and renderers) release together and often: one update for the three, so the tests, the pictures and the renders move as one",
			"matchPackageNames": ["/^Anime-Vanguards\\\\//"],
			"groupName": "ree, rur and ror"
		}`,
	);
	fs.writeFileSync(file, old);
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stdout, /renovate\.json updates the tools the tooling runs/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.equal(fs.readFileSync(file, "utf8"), now);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});
