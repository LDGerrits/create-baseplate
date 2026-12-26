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

const marked = (yours: string, before: string, now: string) =>
	`<<<<<<< yours\n${yours}||||||| Baseplate's before\n${before}=======\n${now}>>>>>>> Baseplate's now\n`;

test("leaves a clash to a person: the game's file stays, and a merge goes beside it with only the clash marked", () => {
	const rest = "two\nthree\nfour\n";
	const result = plan({ a: `old\n${rest}five\n` }, { a: `mine\n${rest}five\n` }, { a: `new\n${rest}FIVE\n` });
	assert.deepEqual(result.write, { "a.baseplate-new": `${marked("mine\n", "old\n", "new\n")}${rest}FIVE\n` });
	assert.deepEqual(result.conflicts, ["a"]);
	assert.deepEqual(result.base, { a: `new\n${rest}FIVE\n` }, "a person's merge of the two is kept next time");
	assert.deepEqual(plan(result.base, { a: "merged\n" }, result.base).write, {});
});

test("leaves the template's whole file beside one git can't merge, such as one saved as UTF-16", () => {
	const utf16 = Buffer.from("mine\n", "utf16le").toString();
	const result = plan({ a: "old\n" }, { a: utf16 }, { a: "new\n" });
	assert.deepEqual(result.write, { "a.baseplate-new": "new\n" });
	assert.deepEqual(result.conflicts, ["a"]);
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
	assert.deepEqual(changed.kept, ["a"], "named, since an agent still reads a dropped skill the game kept");
	assert.deepEqual(dropped.kept, []);
});

test("doesn't bring back a file the game deleted", () => {
	const result = plan({ a: "old\n" }, {}, { a: "new\n" });
	assert.deepEqual(result.write, {});
	assert.deepEqual(result.base, { a: "new\n" }, "remembered, so the next update doesn't add it either");
});

test("leaves a file alone that has nothing of Baseplate's, whose version someone deleted instead of merging", () => {
	const base = { a: "# Game\n\nRun `mise run check` before you finish.\n" };
	const theirs = { a: "# Game\n\nRun `mise run check` before you stop.\n" };
	const own = plan(base, { a: "# Game\n\nAsk before you add a package.\n" }, theirs);
	assert.deepEqual(own.write, {});
	assert.deepEqual(own.conflicts, []);
	assert.deepEqual(own.base, theirs);
	const merged = plan(base, { a: "# Mine\n\nRun `mise run check` before you finish. Ask me first.\n" }, theirs);
	assert.deepEqual(merged.conflicts, ["a"], "a file with a line of Baseplate's follows it");
});

test("keeps a clash no one merged with what is settled in it, adds later changes to it, and drops it once the files agree", () => {
	const rest = "two\nthree\nfour\n";
	const base = { a: `new\n${rest}` };
	const waiting = { a: `half settled\n${rest}` };
	const again = planSync(base, { a: "mine\n" }, base, mergeText, waiting);
	assert.deepEqual(again.write, {});
	assert.deepEqual(again.conflicts, ["a"]);
	const later = planSync(base, { a: "mine\n" }, { a: `new\n${rest}five\n` }, mergeText, waiting);
	assert.deepEqual(later.write, { "a.baseplate-new": `half settled\n${rest}five\n` });
	assert.deepEqual(later.conflicts, ["a"]);
	const left = { a: plan({ a: "old\n" }, { a: "mine\n" }, { a: "new\n" }).write["a.baseplate-new"] ?? "" };
	const undone = planSync({ a: "old\n" }, { a: "mine\n" }, { a: "new\n" }, mergeText, left);
	assert.deepEqual(undone.write, {}, "git put back all but the merge, and the upgrade makes the same one");
	assert.deepEqual(undone.conflicts, ["a"]);
	const settled = planSync({ a: "t1\n" }, { a: "t2\n" }, { a: "t2\n" }, mergeText, { a: "t2\n" });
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
	spawnSync("node", [CLI, "upgrade", "--files-only", ...args], { cwd: dir, encoding: "utf8" });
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

test("refuses to sync a game whose add-on this version doesn't have, rather than drop its agent files", () => {
	const dir = createGame("--language", "typescript");
	const pkg = recordOf(dir);
	pkg.addOns = { ...pkg.addOns, places: "many" };
	saveRecord(dir, pkg);
	const before = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
	const run = sync(dir);
	assert.equal(run.status, 1);
	assert.match(run.stderr, /--places many isn't a choice/);
	assert.equal(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), before, "nothing changed");
});

test("updates a game's agent files from an older template, keeping its own edits", () => {
	const dir = createGame();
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
	assert.deepEqual(
		Object.keys(readBase(dir).files).filter((file) => file.startsWith(".claude/worktrees/")),
		[],
	);
	assert.equal(fs.readFileSync(path.join(worktree, "AGENTS.md.baseplate-new"), "utf8"), "theirs\n", "its clash stays");
});

test("puts its push hook where Git LFS wrote one of its own, which Baseplate's runs", () => {
	const dir = createGame();
	const base = readBase(dir);
	const hook = ".githooks/pre-push";
	const ours = fs.readFileSync(path.join(dir, hook), "utf8");
	delete base.files[hook];
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	fs.writeFileSync(
		path.join(dir, hook),
		'#!/bin/sh\ncommand -v git-lfs >/dev/null 2>&1 || exit 2\ngit lfs pre-push "$@"\n',
	);

	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.equal(fs.readFileSync(path.join(dir, hook), "utf8"), ours);
});

test("creates a game in a folder named upgrade only when written ./upgrade", () => {
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-sync-"));
	temps.push(cwd);
	const bare = spawnSync("node", [CLI, "upgrade", "--files-only"], { cwd, encoding: "utf8" });
	assert.equal(bare.status, 1, "outside a game, upgrade says there's none");
	assert.ok(!fs.existsSync(path.join(cwd, "upgrade")));
	const run = spawnSync("node", [CLI, "./upgrade", "--json", "--no-install", "--no-git"], { cwd, encoding: "utf8" });
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(fs.existsSync(path.join(cwd, "upgrade", "AGENTS.md")));
});

test("stops on a clash, leaving the merge to finish beside the game's file", () => {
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
	assert.match(run.stderr, /edit-world\/SKILL\.md/);
	assert.match(run.stdout, /once the file above is merged/);
	assert.equal(
		fs.readFileSync(path.join(dir, `${file}.baseplate-new`), "utf8"),
		current.replace(`${firstLine}\n`, marked(`${firstLine} (ours)\n`, `${firstLine} (old)\n`, `${firstLine}\n`)),
	);
	const check = sync(dir, "--check");
	assert.equal(check.status, 1, "the clash stays until a person settles it");
	assert.match(check.stderr, /^✗ \S+SKILL\.md: you and Baseplate changed the same lines\..+\n$/);
});

test("merges into a checkout with CRLF by line, and keeps each file's line endings", () => {
	const dir = createGame("--language", "luau");
	const [skill, clash] = [".agents/skills/upgrade/SKILL.md", ".github/workflows/ci.yml"];
	const base = readBase(dir);
	const current = { ...base.files };
	const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
	const crlf = (text = "") => text.replaceAll("\n", "\r\n");
	for (const file of [skill, "AGENTS.md", clash]) base.files[file] = `old\n${current[file]}`;
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	const ours = { ...base.files, "AGENTS.md": `${base.files["AGENTS.md"]}mine\n`, [clash]: `mine\n${current[clash]}` };
	for (const [file, text] of Object.entries(ours)) fs.writeFileSync(path.join(dir, file), crlf(text));
	const tooling = ".baseplate/tooling/lib/updates.ts";
	fs.writeFileSync(path.join(dir, tooling), crlf(read(tooling)));

	const run = sync(dir);
	assert.deepEqual(run.stdout.match(/^(updated|added|replaced) .+$/gm), [`updated ${skill}`, "updated AGENTS.md"]);
	assert.ok(read(skill) === crlf(current[skill]));
	assert.ok(read("AGENTS.md") === crlf(`${current["AGENTS.md"]}mine\n`));
	assert.ok(read(`${clash}.baseplate-new`) === crlf(`${marked("mine\n", "old\n", "")}${current[clash]}`));
	assert.deepEqual(readBase(dir).files, current);
});

test("the game's check names a clash in any file the kit writes, until the merge is moved into place", () => {
	const dir = createGame("--language", "luau");
	const files = [".github/workflows/ci.yml", ".github/instructions/upgrade.instructions.md", ".githooks/pre-commit"];
	const base = readBase(dir);
	const settled: Files = {};
	for (const file of files) {
		const current = base.files[file] ?? "";
		base.files[file] = `# old\n${current}`;
		fs.writeFileSync(path.join(dir, file), `# ours\n${current}`);
		settled[file] = `# both\n${current}`;
	}
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	assert.equal(sync(dir).status, 1);
	const check = () => {
		const script = [".baseplate/tooling/scripts/agent-files.ts", "--check"];
		return spawnSync("node", script, { cwd: dir, encoding: "utf8" });
	};
	const named = () =>
		[...check().stdout.matchAll(/^✗ (\S+): you and Baseplate changed the same lines/gm)].map((m) => m[1]);
	assert.deepEqual(named().sort(), files.toSorted());
	for (const [file, text] of Object.entries(settled)) fs.writeFileSync(path.join(dir, `${file}.baseplate-new`), text);
	assert.deepEqual(named().sort(), files.toSorted(), "settled, but not in place yet");
	assert.match(
		sync(dir, "--check").stderr,
		/^✗ \.github\/workflows\/ci\.yml: you and Baseplate changed the same lines/m,
	);
	for (const file of files) fs.renameSync(path.join(dir, `${file}.baseplate-new`), path.join(dir, file));
	assert.equal(check().status, 0, check().stdout);
});

test("replaces the tooling whole, whatever was changed in it, and --check names it", () => {
	const dir = createGame();
	const check = path.join(dir, ".baseplate/tooling/scripts/check.ts");
	const original = fs.readFileSync(check, "utf8");
	fs.writeFileSync(check, `${original}\n// changed by hand\n`);
	fs.writeFileSync(path.join(dir, ".baseplate/tooling/scripts/extra.ts"), "export {};\n");
	const stale = spawnSync("node", [CLI, "upgrade", "--check"], { cwd: dir, encoding: "utf8" });
	assert.equal(stale.status, 1);
	assert.match(
		stale.stderr,
		/\.baseplate\/tooling isn't create-baseplate .*'s: run `mise run upgrade`, which replaces it/,
	);
	const run = spawnSync("node", [CLI, "upgrade", "--files-only"], { cwd: dir, encoding: "utf8" });
	assert.equal(run.status, 0, run.stdout);
	assert.equal(fs.readFileSync(check, "utf8"), original);
	assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/scripts/extra.ts")));
	assert.equal(spawnSync("node", [CLI, "upgrade", "--check"], { cwd: dir, encoding: "utf8" }).status, 0);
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

test("sync pins and locks Biome when the project comes to have a biome.json", () => {
	const dir = createGame("--language", "luau", "--start", "empty");
	assert.doesNotMatch(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"), /biome/);
	fs.writeFileSync(path.join(dir, "biome.json"), "{}\n");
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stderr, /lacks Biome/);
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
	const engine = "github:Anime-Vanguards/r-engine";
	const built = kitTools[engine] as string;
	assert.match(built, /^\d+\.\d+\.\d+$/);
	const mise = path.join(dir, "mise.toml");
	const lock = path.join(dir, "mise.lock");
	const original = { mise: fs.readFileSync(mise, "utf8"), lock: fs.readFileSync(lock, "utf8") };
	fs.writeFileSync(mise, original.mise.replace(`"${engine}" = "${built}"`, `"${engine}" = "99.0.0"`));
	fs.writeFileSync(
		lock,
		original.lock.replace(`version = "${built}"\nbackend = "${engine}"`, `version = "99.0.0"\nbackend = "${engine}"`),
	);
	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stderr, /r-engine.*99\.0\.0.*run `mise run upgrade`/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(run.stdout, new RegExp(`r-engine.*99\\.0\\.0.*${built.replaceAll(".", "\\.")}`));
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
	const rojo = /^"github:rojo-rbx\/rojo" = "[^"]+"$/m;
	const pinned = rojo.exec(fs.readFileSync(mise, "utf8"))?.[0];
	fs.writeFileSync(mise, fs.readFileSync(mise, "utf8").replace(rojo, '"github:rojo-rbx/rojo" = "7.0.0"'));
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	const lock = fs.readFileSync(path.join(dir, "mise.lock"), "utf8");
	assert.match(lock, /^\[\[tools\."aqua:biomejs\/biome"\]\]$/m);
	assert.equal(rojo.exec(fs.readFileSync(mise, "utf8"))?.[0], pinned);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("sync brings the commit hook, the kit's root configs and the workflows up to date, keeping the game's edits", () => {
	for (const language of ["luau", "typescript"]) {
		const dir = createGame("--language", language);
		const files = [
			".githooks/pre-commit",
			".github/workflows/publish.yml",
			...(language === "luau" ? ["tsconfig.json"] : ["pnpm-workspace.yaml"]),
		];
		const current = Object.fromEntries(files.map((file) => [file, fs.readFileSync(path.join(dir, file), "utf8")]));
		const base = readBase(dir);
		for (const file of files) {
			assert.ok(file in base.files, `${language}: ${file} is recorded`);
			base.files[file] = `${current[file]}# older\n`;
			fs.writeFileSync(path.join(dir, file), `${current[file]}# older\n`);
		}
		fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
		const ci = path.join(dir, ".github/workflows/ci.yml");
		fs.appendFileSync(ci, "# the game's own step\n");
		assert.equal(sync(dir, "--check").status, 1, language);
		const run = sync(dir);
		assert.equal(run.status, 0, run.stdout + run.stderr);
		for (const file of files) assert.equal(fs.readFileSync(path.join(dir, file), "utf8"), current[file], file);
		assert.match(fs.readFileSync(ci, "utf8"), /# the game's own step\n$/);
		assert.ok(".github/workflows/ci.yml" in readBase(dir).files, "recorded");
		assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
	}
});

test("sync moves the pins a game left at Baseplate's to this version's, and keeps the game's own", () => {
	const dir = createGame("--language", "luau");
	const base = JSON.parse(fs.readFileSync(path.join(dir, BASE), "utf8")) as {
		pins: Record<string, Record<string, string>>;
	};
	const stylua = "github:JohnnyMorganz/StyLua";
	const current = { stylua: base.pins["mise.toml"]?.[stylua], charm: base.pins["wally.toml"]?.["dependencies.Charm"] };
	assert.ok(current.stylua && current.charm, "the record holds the pins Baseplate wrote");
	const mise = path.join(dir, "mise.toml");
	const lock = path.join(dir, "mise.lock");
	const wally = path.join(dir, "wally.toml");
	const original = { mise: fs.readFileSync(mise, "utf8"), lock: fs.readFileSync(lock, "utf8") };
	// As an earlier release left it: StyLua and Charm older, and Vide moved by the game itself.
	fs.writeFileSync(mise, original.mise.replace(`"${stylua}" = "${current.stylua}"`, `"${stylua}" = "2.0.0"`));
	fs.writeFileSync(
		lock,
		original.lock.replace(
			`version = "${current.stylua}"\nbackend = "${stylua}"`,
			`version = "2.0.0"\nbackend = "${stylua}"`,
		),
	);
	const vide = /Vide = "centau\/vide@=([^"]+)"/.exec(fs.readFileSync(wally, "utf8"))?.[1];
	fs.writeFileSync(
		wally,
		fs
			.readFileSync(wally, "utf8")
			.replace(`"${current.charm}"`, '"littensy/charm@=0.10.0"')
			.replace(`centau/vide@=${vide}`, "centau/vide@=9.9.9"),
	);
	base.pins["mise.toml"] = { ...base.pins["mise.toml"], [stylua]: "2.0.0" };
	base.pins["wally.toml"] = {
		...base.pins["wally.toml"],
		"dependencies.Charm": "littensy/charm@=0.10.0",
		"dependencies.Vide": "centau/vide@=0.0.1",
	};
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));

	const check = sync(dir, "--check");
	assert.equal(check.status, 1);
	assert.match(check.stderr, /StyLua.*2\.0\.0/);
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.match(run.stdout, /dependencies\.Charm littensy\/charm@=0\.10\.0 → /);
	assert.match(run.stdout, /dependencies\.Vide stays at your centau\/vide@=9\.9\.9/);
	assert.equal(fs.readFileSync(mise, "utf8"), original.mise);
	assert.equal(fs.readFileSync(lock, "utf8"), original.lock, "locked at the version it moved to");
	assert.match(fs.readFileSync(wally, "utf8"), new RegExp(`Charm = "${current.charm}"`));
	assert.match(fs.readFileSync(wally, "utf8"), /centau\/vide@=9\.9\.9/);
	assert.equal(sync(dir, "--check").status, 0, sync(dir, "--check").stdout);
});

test("sync keeps .claude/skills as a Windows clone or checkout has it: a copy it refreshes, or git's file", () => {
	const dir = createGame("--language", "luau");
	const at = (...file: string[]) => path.join(dir, ...file);
	const skills = at(".claude/skills");
	const skill = "edit-world/SKILL.md";
	const edited = "upgrade/SKILL.md";
	const now = fs.readFileSync(at(".agents/skills", skill), "utf8");
	fs.rmSync(skills);
	const base = readBase(dir);
	for (const file of [skill, "dropped/SKILL.md"]) {
		base.files[`.agents/skills/${file}`] = "old\n";
		fs.mkdirSync(path.dirname(at(".agents/skills", file)), { recursive: true });
		fs.writeFileSync(at(".agents/skills", file), "old\n");
	}
	fs.writeFileSync(at(BASE), JSON.stringify(base));
	fs.cpSync(at(".agents/skills"), skills, { recursive: true });
	fs.mkdirSync(path.join(skills, "mine"));
	fs.writeFileSync(path.join(skills, "mine/SKILL.md"), "mine\n");
	fs.appendFileSync(path.join(skills, edited), "mine\n");
	if (process.platform !== "win32") {
		for (const folder of [".agents/skills", ".claude/skills"]) fs.symlinkSync("../../src", at(folder, "linked"));
	}
	const copied = sync(dir);
	assert.equal(copied.status, 0, copied.stdout + copied.stderr);
	assert.ok(fs.lstatSync(skills).isDirectory(), "still a copy");
	assert.equal(fs.readFileSync(path.join(skills, skill), "utf8"), now, "refreshed from .agents/skills");
	assert.ok(!fs.existsSync(path.join(skills, "dropped")), "gone with the one it copied");
	assert.equal(fs.readFileSync(path.join(skills, "mine/SKILL.md"), "utf8"), "mine\n", "a skill of the user's own");
	assert.match(fs.readFileSync(path.join(skills, edited), "utf8"), /mine\n$/, "and an edit of a copied one");
	assert.match(copied.stdout, /^kept \.claude\/skills\/upgrade\/SKILL\.md/m);
	assert.ok(!Object.keys(readBase(dir).files).some((file) => file.startsWith(".claude/skills/")));

	fs.rmSync(skills, { recursive: true });
	fs.mkdirSync(path.join(skills, "mine"), { recursive: true });
	fs.writeFileSync(path.join(skills, "mine/SKILL.md"), "mine\n");
	assert.equal(sync(dir).status, 0);
	assert.deepEqual(fs.readdirSync(skills), ["mine"], "a folder with none of Baseplate's in it is the project's own");

	fs.rmSync(skills, { recursive: true });
	fs.writeFileSync(skills, "../.agents/skills");
	const asFile = sync(dir);
	assert.equal(asFile.status, 0, asFile.stdout + asFile.stderr);
	assert.equal(fs.readFileSync(skills, "utf8"), "../.agents/skills", "mise run install makes it a link again");

	fs.rmSync(skills);
	assert.equal(sync(dir).status, 0);
	assert.ok(fs.lstatSync(skills).isSymbolicLink(), "made again where it was gone");
});

test("sync leaves a file the kit gave the game that is now the starter's, as the game's own", () => {
	const dir = createGame("--language", "luau");
	const file = "selene.toml";
	const base = readBase(dir);
	assert.ok(!(file in base.files), "the starter's, not the kit's");
	base.files[file] = fs.readFileSync(path.join(dir, file), "utf8");
	fs.writeFileSync(path.join(dir, BASE), JSON.stringify(base));
	const run = sync(dir);
	assert.equal(run.status, 0, run.stdout + run.stderr);
	assert.ok(fs.existsSync(path.join(dir, file)), run.stdout);
	assert.ok(!(file in readBase(dir).files));
});
