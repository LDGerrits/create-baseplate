import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { isRenovateManaged, sharedFiles, staleCopies } from "../../scripts/share.ts";
import "./helpers.ts";

const TEMPLATE = path.resolve(import.meta.dirname, "../template");
const SHARED = [
	".agents/hooks",
	".agents/skills",
	".baseplate/tooling",
	".claude",
	".codex",
	".cursor",
	".gemini",
	".githooks",
	".github",
	".devcontainer",
	".editorconfig",
	".env.example",
	".gitattributes",
];
// In shared/, these would act on shared/ itself in this repo, or a base's .gitignore would keep its copy in git.
const IN_EACH_BASE = new Set([".editorconfig", ".env.example", ".gitattributes"]);
const BY_LANGUAGE = new Set([
	".agents/skills/build-ui/SKILL.md",
	".agents/skills/save-and-sync/SKILL.md",
	".claude/rules/save-and-sync.md",
	".cursor/rules/save-and-sync.mdc",
	".github/instructions/save-and-sync.instructions.md",
	".agents/skills/write-tests/engine-specs.md",
	".baseplate/tooling/scripts/dev.ts",
	".baseplate/tooling/package.json",
	".baseplate/tooling/pnpm-lock.yaml",
	".baseplate/tooling/hooks/edited.ts",
	".baseplate/tooling/hooks/hooks.test.ts",
	".devcontainer/devcontainer.json",
	".github/workflows/ci.yml",
	".baseplate/tooling/scripts/check-place.luau",
	".baseplate/tooling/scripts/check-sources.ts",
	".baseplate/tooling/scripts/check.ts",
	".baseplate/tooling/lib/sides.test.ts",
	".baseplate/tooling/lib/sides.ts",
	".baseplate/tooling/scripts/source-rules.test.ts",
	".baseplate/tooling/scripts/source-rules.ts",
	".baseplate/tooling/scripts/test/jest.luau",
	".baseplate/tooling/scripts/unguarded-remotes.test.ts",
	".baseplate/tooling/scripts/unguarded-remotes.ts",
]);

const files = (language: string) => {
	const base = path.join(TEMPLATE, language, "base");
	const listed = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", ...SHARED], {
		cwd: base,
		encoding: "utf8",
	});
	assert.equal(listed.status, 0, listed.stderr);
	return listed.stdout.split("\0").filter((file) => file !== "" && fs.lstatSync(path.join(base, file)).isFile());
};

const read = (language: string, file: string) => fs.readFileSync(path.join(TEMPLATE, language, "base", file), "utf8");

test("each base's copy of shared/ is up to date, and git ignores the copies", () => {
	assert.deepEqual(staleCopies(TEMPLATE), [], "edit cli/template/shared/, then run `node scripts/share.ts`");
	const ignored = fs.readFileSync(path.join(TEMPLATE, ".gitignore"), "utf8").split("\n");
	assert.deepEqual(
		ignored.filter((line) => line.startsWith("/")),
		sharedFiles(TEMPLATE).map((file) => `/*/base/${file}`),
		"run `node scripts/share.ts`, which writes cli/template/.gitignore",
	);
	const tracked = spawnSync("git", ["ls-files", "-z", "--", ...sharedFiles(TEMPLATE).map((file) => `*/base/${file}`)], {
		cwd: TEMPLATE,
		encoding: "utf8",
	});
	assert.deepEqual(
		tracked.stdout.split("\0").filter(Boolean),
		[],
		"git rm --cached the copies: git keeps a tracked file it ignores",
	);
});

test("shared/ holds no file Renovate updates, which it updates in each base", () => {
	assert.deepEqual(sharedFiles(TEMPLATE).filter(isRenovateManaged), []);
});

test("the tooling keeps what the root configs of games already made import from it, which no sync changes", async () => {
	const imported = {
		"game.ts": ["gameModel"],
		"rojo-project.ts": ["pathsIn"],
		"sides.ts": ["sideRestrictions", "sideZones"],
	};
	for (const [file, names] of Object.entries(imported)) {
		const lib = (await import(
			pathToFileURL(path.join(TEMPLATE, "typescript/base/.baseplate/tooling/lib", file)).href
		)) as object;
		for (const name of names) assert.ok(name in lib, `lib/${file} no longer has ${name}`);
	}
});

test("a tooling file both templates have alike is in shared/, unless Renovate updates it", () => {
	const shared = new Set(sharedFiles(TEMPLATE));
	const luau = new Set(files("luau"));
	const unshared = files("typescript").filter(
		(file) =>
			luau.has(file) &&
			!shared.has(file) &&
			!isRenovateManaged(file) &&
			!IN_EACH_BASE.has(file) &&
			read("typescript", file) === read("luau", file),
	);
	assert.deepEqual(unshared, [], "move the file to cli/template/shared/");
});

test("a tooling file both templates have outside shared/ is the same in both, unless it differs by language", () => {
	const shared = new Set(sharedFiles(TEMPLATE));
	const luau = new Set(files("luau"));
	const drifted = files("typescript").filter(
		(file) =>
			luau.has(file) && !shared.has(file) && !BY_LANGUAGE.has(file) && read("typescript", file) !== read("luau", file),
	);
	assert.deepEqual(drifted, [], "copy the change to the other template, or list the file as differing by language");
});
