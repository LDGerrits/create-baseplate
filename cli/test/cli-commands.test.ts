import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { platformProblem } from "../src/base/platform.ts";
import { oneTypoFrom } from "../src/base/typo.ts";
import { detectAgentTools, parseAgentTools } from "../src/domain/agent-files/agent-tools.ts";
import { changesSince } from "../template/shared/.baseplate/tooling/lib/updates.ts";
import { CLI, create, GIT_IDENTITY, needGames, recordOf, saveRecord, tempDir, test } from "./helpers.ts";

test("oneTypoFrom counts one letter added, dropped, changed, or a swapped pair", () => {
	for (const typo of ["adpot", "adop", "adoptt", "adapt"]) assert.ok(oneTypoFrom(typo, "adopt"), typo);
	assert.ok(!oneTypoFrom("song", "sync"), "a word two letters off is a name, not a typo");
	assert.ok(!oneTypoFrom("adopt", "adopt"));
});

const run = (cwd: string, ...args: string[]) => spawnSync("node", [CLI, ...args], { cwd, encoding: "utf8" });

test("a command typed wrong creates nothing, and help lists the commands", () => {
	const dir = tempDir();
	const typo = run(dir, "adpot", "--json");
	assert.equal(typo.status, 2);
	assert.match(JSON.parse(typo.stdout).error, /did you mean node \S+ adopt\? .* write \.\/adpot/);
	assert.match(run(dir, "update").stderr, /did you mean node \S+ upgrade\?/);
	assert.match(run(dir, "version").stderr, /did you mean node \S+ --version\?/);
	assert.match(run(dir, "init").stderr, /did you mean node \S+ my-game\? .* folder named init, write \.\/init/);
	assert.match(run(dir, "create", "shop", "--yes").stderr, /did you mean node \S+ shop --yes\?/);
	assert.match(run(dir, "Create", "shop").stderr, /did you mean node \S+ shop\?/);
	assert.match(run(dir, "Adopt").stderr, /did you mean node \S+ adopt\?/);
	for (const short of ["dco", "docs"]) assert.match(run(dir, short).stderr, /did you mean node \S+ doc\?/, short);
	for (const name of ["dog", "dock", "do"])
		assert.equal(run(dir, name, "--help").status, 0, `${name}: a word one letter off a short command can name a game`);
	assert.ok(!fs.existsSync(path.join(dir, "adpot")));

	const help = run(dir, "help");
	assert.equal(help.status, 0);
	assert.match(help.stdout, /adopt \[dir\][\s\S]*upgrade[\s\S]*doc \[topic\]/);
	assert.ok(!fs.existsSync(path.join(dir, "help")), "help prints help, not a game");

	assert.match(run(dir, "upgrade", "--help").stdout, /^Usage: create-baseplate upgrade/);
	for (const args of [["upgrade"], ["upgrade", "--files-only"], ["upgrade", "--check"]]) {
		const upgrade = run(dir, ...args);
		assert.equal(upgrade.status, 1);
		assert.match(upgrade.stderr, /No game here/);
	}
	assert.ok(!fs.existsSync(path.join(dir, "upgrade")), "upgrade outside a game doesn't create one");
	assert.match(run(dir, "sync").stderr, /did you mean node \S+ upgrade --files-only\?/);
	assert.match(run(dir, "doc", "--help").stdout, /Read one with node \S+ doc <topic>/);
});

test("upgrade and setup refuse a flag they don't take, before doing anything", () => {
	const dir = tempDir();
	for (const [args, expected] of [
		[["upgrade", "--chek"], /upgrade takes only --files-only, --check, not --chek/],
		[["setup", "now"], /setup takes no arguments, not now/],
	] as const) {
		const refused = run(dir, ...args);
		assert.equal(refused.status, 1, args.join(" "));
		assert.match(refused.stderr, expected);
		assert.equal(refused.stdout, "");
	}
});

test("a flag commander refuses reads once as an error in --json", () => {
	const refused = run(tempDir(), "--bogus", "--json");
	assert.equal(refused.status, 1);
	assert.equal(JSON.parse(refused.stdout).error, "unknown option '--bogus'");
});

test("--agents sets the game up for the tools named, and sync keeps to them", () => {
	const cwd = tempDir();
	const game = (name: string, agents: string) => {
		const result = create(cwd, name, "--no-git", "--agents", agents);
		assert.equal(result.status, 0, result.stdout + result.stderr);
		return path.join(cwd, name);
	};
	const claude = game("claude-only", "claude");
	const has = (dir: string, file: string) => fs.existsSync(path.join(dir, file));
	assert.ok(
		has(claude, ".claude/settings.json") &&
			has(claude, "AGENTS.md") &&
			has(claude, ".baseplate/tooling/hooks/guard.ts"),
	);
	for (const file of [
		".codex",
		".cursor",
		".gemini",
		".github/hooks",
		".github/instructions",
		".github/workflows/copilot-setup-steps.yml",
	]) {
		assert.ok(!has(claude, file), file);
	}
	assert.ok(has(claude, ".github/workflows/ci.yml"), "the game's own workflows stay");
	assert.deepEqual(recordOf(claude).agents, ["claude"]);

	const codex = game("codex-only", "codex");
	assert.ok(has(codex, ".codex/hooks.json"));
	assert.ok(has(codex, ".claude/rules/write-tests.md"), "the edit hook reads Codex's skill paths there");
	assert.ok(!has(codex, ".claude/settings.json") && !has(codex, ".claude/plugins"));
	const sync = spawnSync("node", [CLI, "upgrade", "--check"], { cwd: codex, encoding: "utf8" });
	assert.equal(sync.status, 0, sync.stdout);

	const bad = create(cwd, "bad", "--no-git", "--agents", "claude,vim");
	assert.equal(bad.status, 1);
	assert.match(JSON.parse(bad.stdout).error, /--agents takes a comma-separated list of .*; not vim/);
});

test("detectAgentTools finds the tools on the PATH, and Claude Code running this", () => {
	const bin = tempDir();
	fs.writeFileSync(path.join(bin, "cursor-agent"), "");
	fs.writeFileSync(path.join(bin, "gemini"), "");
	assert.deepEqual(detectAgentTools({ PATH: bin }, "linux"), ["cursor", "gemini"]);
	assert.deepEqual(detectAgentTools({ PATH: "", CLAUDECODE: "1" }, "linux"), ["claude"]);
	const bundled = path.join(tempDir(), "github.copilot-chat", "copilotCli");
	fs.mkdirSync(bundled, { recursive: true });
	fs.writeFileSync(path.join(bundled, "copilot"), "");
	assert.deepEqual(detectAgentTools({ PATH: bundled }, "linux"), []);
	fs.writeFileSync(path.join(bin, "copilot"), "");
	const both = [bundled, bin].join(path.delimiter);
	assert.deepEqual(detectAgentTools({ PATH: both }, "linux"), ["cursor", "copilot", "gemini"]);
	assert.deepEqual(parseAgentTools("all"), ["claude", "codex", "cursor", "copilot", "gemini"]);
	assert.deepEqual(parseAgentTools("Gemini, claude"), ["claude", "gemini"]);
});

test("a game is made only on the platforms r-engine, r-object and rbx-merge ship builds for", () => {
	assert.equal(platformProblem("linux", "x64"), undefined);
	assert.equal(platformProblem("darwin", "arm64"), undefined);
	assert.equal(platformProblem("win32", "x64"), undefined);
	for (const [platform, arch] of [
		["darwin", "x64"],
		["linux", "arm64"],
		["win32", "arm64"],
	]) {
		assert.match(platformProblem(platform, arch) ?? "", new RegExp(`no build for ${platform}-${arch}`));
	}
});

function fakeMise(status = 0) {
	const bin = tempDir();
	const log = path.join(bin, "calls.log");
	fs.writeFileSync(path.join(bin, "mise"), `#!/bin/sh\necho "$*" >> "${log}"\nexit ${status}\n`, { mode: 0o755 });
	return {
		env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
		calls: () => fs.readFileSync(log, "utf8").trim().split("\n"),
	};
}

test("upgrade moves a game to this version, the tools its tooling runs with it, then installs and checks", {
	skip: process.platform === "win32",
}, () => {
	const cwd = tempDir();
	assert.equal(create(cwd, "game", "--no-git", "--language", "luau").status, 0);
	const dir = path.join(cwd, "game");
	const recordFile = path.join(dir, ".baseplate/project.json");
	fs.writeFileSync(recordFile, fs.readFileSync(recordFile, "utf8").replace(/"version": "[^"]+"/, '"version": "0.0.1"'));
	const mise = path.join(dir, "mise.toml");
	const pinned = fs.readFileSync(mise, "utf8");
	fs.writeFileSync(mise, pinned.replace(/("github:rojo-rbx\/rojo" = )"[^"]+"/, '$1"7.0.0"'));
	const fake = fakeMise();
	const upgrade = spawnSync("node", [CLI, "upgrade"], { cwd: dir, encoding: "utf8", env: fake.env });
	assert.equal(upgrade.status, 0, upgrade.stdout + upgrade.stderr);
	const version = JSON.parse(fs.readFileSync(path.join(path.dirname(CLI), "..", "package.json"), "utf8")).version;
	assert.match(upgrade.stdout, new RegExp(`from create-baseplate 0\\.0\\.1 to ${version.replaceAll(".", "\\.")}`));
	assert.equal(recordOf(dir).version, version);
	assert.equal(fs.readFileSync(mise, "utf8"), pinned, "Rojo is back at the tooling's version");
	assert.deepEqual(fake.calls(), ["install", "run install", "run check", "run test --engine-specs"]);
	assert.match(upgrade.stdout, /What changed in create-baseplate since 0\.0\.1:/);
	assert.match(upgrade.stdout, /## 0\.5\.0/);
	assert.match(upgrade.stdout, /git diff/);
});

test("upgrade relocks a roblox-ts game's npm packages, which the sync may have moved", {
	skip: process.platform === "win32",
}, () => {
	const cwd = tempDir();
	assert.equal(create(cwd, "game", "--no-git", "--language", "typescript").status, 0);
	const fake = fakeMise();
	const upgrade = spawnSync("node", [CLI, "upgrade"], { cwd: path.join(cwd, "game"), encoding: "utf8", env: fake.env });
	assert.equal(upgrade.status, 0, upgrade.stdout + upgrade.stderr);
	assert.deepEqual(fake.calls().slice(0, 3), ["install", "x -- pnpm install --no-frozen-lockfile", "run install"]);
	assert.doesNotMatch(upgrade.stdout, /To install what moved/);
});

test("sync says how to install what it moved, npm's lockfile first, and nothing when nothing moved", () => {
	const cwd = tempDir();
	assert.equal(create(cwd, "game", "--no-git", "--language", "typescript").status, 0);
	const dir = path.join(cwd, "game");
	assert.doesNotMatch(run(dir, "upgrade", "--files-only").stdout, /To install/);
	const mise = path.join(dir, "mise.toml");
	fs.writeFileSync(mise, fs.readFileSync(mise, "utf8").replace(/("github:rojo-rbx\/rojo" = )"[^"]+"/, '$1"7.0.0"'));
	assert.match(
		run(dir, "upgrade", "--files-only").stdout,
		/^To install what moved, run `mise install`, then `mise x -- pnpm install --no-frozen-lockfile`, then `mise run install`\.$/m,
	);
});

test("upgrade leaves an adopted project's packages to its own package manager", {
	skip: process.platform === "win32",
}, () => {
	needGames();
	const dir = tempDir();
	const files: Record<string, string> = {
		"package.json": JSON.stringify({ name: "old-game", devDependencies: { "roblox-ts": "3.0.0" } }),
		"package-lock.json": "{}",
		"default.project.json": JSON.stringify({ name: "old-game", tree: { $className: "DataModel" } }),
		"tsconfig.json": '{ "include": ["src"] }',
		"src/main.server.ts": 'print("hi");\n',
	};
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	const adopted = run(dir, "adopt", "--no-install", "--json", "--agents", "claude");
	assert.equal(adopted.status, 0, adopted.stdout + adopted.stderr);
	const fake = fakeMise();
	const upgrade = spawnSync("node", [CLI, "upgrade"], { cwd: dir, encoding: "utf8", env: fake.env });
	assert.equal(upgrade.status, 0, upgrade.stdout + upgrade.stderr);
	assert.deepEqual(fake.calls(), ["install", "run install", "run check", "run test --engine-specs"]);
});

test("upgrade stops where the check or the install fails, and won't move a game back", {
	skip: process.platform === "win32",
}, () => {
	const cwd = tempDir();
	assert.equal(create(cwd, "game", "--no-git", "--language", "luau").status, 0);
	const dir = path.join(cwd, "game");
	const failing = fakeMise(1);
	const upgrade = spawnSync("node", [CLI, "upgrade"], { cwd: dir, encoding: "utf8", env: failing.env });
	assert.equal(upgrade.status, 1);
	assert.deepEqual(failing.calls(), ["install"]);
	const recordFile = path.join(dir, ".baseplate/project.json");
	fs.writeFileSync(
		recordFile,
		fs.readFileSync(recordFile, "utf8").replace(/"version": "[^"]+"/, '"version": "999.0.0"'),
	);
	const back = spawnSync("node", [CLI, "upgrade"], { cwd: dir, encoding: "utf8", env: fakeMise().env });
	assert.equal(back.status, 1);
	assert.match(back.stderr, /999\.0\.0, newer than/);
	assert.equal(recordOf(dir).version, "999.0.0");
	assert.match(run(tempDir(), "upgrade").stderr, /No game here/);
	assert.match(run(tempDir(), "upgrade", "--help").stdout, /^Usage: create-baseplate upgrade/);
});

test("upgrade won't mix with edits git doesn't have in the files it changes, and finishes with a clash left to merge", {
	skip: process.platform === "win32",
}, () => {
	const cwd = tempDir();
	assert.equal(create(cwd, "game", "--no-git", "--language", "luau", "--agents", "claude").status, 0);
	const dir = path.join(cwd, "game");
	const baseFile = path.join(dir, ".baseplate/agent-files.json");
	const base = JSON.parse(fs.readFileSync(baseFile, "utf8")) as { files: Record<string, string> };
	const agents = base.files["AGENTS.md"] ?? "";
	fs.writeFileSync(baseFile, JSON.stringify({ ...base, files: { ...base.files, "AGENTS.md": `# Before\n${agents}` } }));
	fs.writeFileSync(path.join(dir, "AGENTS.md"), `# Ours\n${agents}`);
	const version = recordOf(dir).version as string;
	saveRecord(dir, { ...recordOf(dir), version: "0.0.1" });
	const git = (...args: string[]) =>
		spawnSync("git", args, { cwd: dir, encoding: "utf8", env: { ...process.env, ...GIT_IDENTITY } });
	for (const args of [
		["init", "--quiet"],
		["add", "-A"],
		["commit", "--quiet", "-m", "Before"],
	])
		assert.equal(git(...args).status, 0);
	const upgrade = (env = fakeMise().env) => spawnSync("node", [CLI, "upgrade"], { cwd: dir, encoding: "utf8", env });

	fs.appendFileSync(path.join(dir, "AGENTS.md"), "not committed\n");
	fs.appendFileSync(path.join(dir, "README.md"), "not committed\n");
	const tooling = ".baseplate/tooling/lib/updates.ts";
	fs.appendFileSync(path.join(dir, tooling), "// not committed\n");
	const refused = upgrade();
	assert.equal(refused.status, 1);
	assert.match(
		refused.stderr,
		/aren't committed: \.baseplate\/tooling\/lib\/updates\.ts, AGENTS\.md\. Commit or stash them/,
	);
	assert.equal(recordOf(dir).version, "0.0.1", "nothing was changed");

	assert.equal(git("checkout", "--", "AGENTS.md", tooling).status, 0);
	const fake = fakeMise();
	const clashed = upgrade(fake.env);
	assert.match(clashed.stderr, /AGENTS\.md\.baseplate-new is the two merged/);
	assert.deepEqual(fake.calls(), ["install", "run install", "run check", "run test --engine-specs"]);
	assert.equal(recordOf(dir).version, version);
	assert.equal(upgrade().status, 0, "the upgrade's own uncommitted changes don't stop the run that finishes it");
});

test("an upgrade that couldn't write a file, once it can, goes on where it was", {
	skip: process.platform === "win32",
}, () => {
	const cwd = tempDir();
	assert.equal(create(cwd, "game", "--no-git", "--language", "luau", "--agents", "claude").status, 0);
	const dir = path.join(cwd, "game");
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const base = JSON.parse(read(".baseplate/agent-files.json")) as { files: Record<string, string> };
	const current = { ...base.files };
	const locked = "rbx-forge.config.ts";
	for (const file of [".agents/skills/upgrade/SKILL.md", locked, "AGENTS.md"]) {
		base.files[file] = `// Before\n${current[file]}`;
		fs.writeFileSync(path.join(dir, file), file === "AGENTS.md" ? `# Ours\n${current[file]}` : base.files[file]);
	}
	fs.writeFileSync(path.join(dir, ".baseplate/agent-files.json"), JSON.stringify(base));
	saveRecord(dir, { ...recordOf(dir), version: "0.0.1" });
	for (const args of [
		["init", "--quiet"],
		["add", "-A"],
		["commit", "--quiet", "-m", "Before"],
	])
		assert.equal(spawnSync("git", args, { cwd: dir, env: { ...process.env, ...GIT_IDENTITY } }).status, 0);
	const upgrade = () => spawnSync("node", [CLI, "upgrade"], { cwd: dir, encoding: "utf8", env: fakeMise().env });
	fs.chmodSync(path.join(dir, locked), 0o444);
	const stopped = upgrade();
	assert.equal(stopped.status, 1);
	assert.match(stopped.stderr, /rbx-forge\.config\.ts/);
	assert.equal(read(".agents/skills/upgrade/SKILL.md"), current[".agents/skills/upgrade/SKILL.md"], "partly written");
	const merge = read("AGENTS.md.baseplate-new");
	fs.chmodSync(path.join(dir, locked), 0o644);
	const finished = upgrade();
	assert.equal(finished.status, 0, finished.stdout + finished.stderr);
	assert.equal(read(locked), current[locked]);
	assert.ok(read("AGENTS.md.baseplate-new") === merge, "the merge it left, not one merged again");
	assert.equal(JSON.parse(read(".baseplate/agent-files.json")).version, recordOf(dir).version);
});

test("upgrade prints the changelog's sections after the game's version, up to this one", () => {
	const changelog = [
		"# create-baseplate",
		"## 0.4.0",
		"### Minor Changes",
		"- abc1234: Four.",
		"## 0.3.1",
		"### Patch Changes",
		"- def5678: Three point one.",
		"## 0.3.0",
		"- 0123abc: Three.",
		"",
	].join("\n\n");
	const changes = changesSince(changelog, "0.3.0", "0.3.1") ?? "";
	assert.match(changes, /^## 0\.3\.1\n\n### Patch Changes\n\n- Three point one\.$/);
	assert.doesNotMatch(changesSince(changelog, "0.2.0", "0.4.0") ?? "", /abc1234/);
	assert.match(changesSince(changelog, "0.2.0", "0.4.0") ?? "", /Four[\s\S]*Three point one[\s\S]*Three\./);
	assert.equal(changesSince(changelog, "0.4.0", "0.4.0"), undefined);
});
