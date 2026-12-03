import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { isRenovateManaged, sharedFiles, staleCopies } from "../../scripts/share.ts";

const TEMPLATE = path.resolve(import.meta.dirname, "../template");
const SHARED = [
	".agents/hooks",
	".baseplate/tooling",
	".claude",
	".codex",
	".cursor",
	".gemini",
	".githooks",
	".github",
	".devcontainer",
];
const BY_LANGUAGE = new Set([
	".baseplate/tooling/scripts/dev.ts",
	".baseplate/tooling/tasks.toml",
	// The TypeScript game adds typescript-language-server, which the Claude plugin of roblox-ts runs.
	".baseplate/tooling/package.json",
	".baseplate/tooling/pnpm-lock.yaml",
	".baseplate/tooling/hooks/edited.ts",
	".baseplate/tooling/hooks/guard.ts",
	".baseplate/tooling/hooks/hooks.test.ts",
	".claude/rules/build-ui.md",
	".claude/rules/upgrade.md",
	".claude/rules/write-tests.md",
	".cursor/rules/build-ui.mdc",
	".cursor/rules/upgrade.mdc",
	".cursor/rules/write-tests.mdc",
	".devcontainer/devcontainer.json",
	".github/instructions/build-ui.instructions.md",
	".github/instructions/upgrade.instructions.md",
	".github/instructions/write-tests.instructions.md",
	".github/renovate.json",
	".github/workflows/ci.yml",
	".github/workflows/renovate-fixups.yml",
	".baseplate/tooling/scripts/check-place.luau",
	".baseplate/tooling/scripts/check-sources.ts",
	".baseplate/tooling/scripts/check.ts",
	".baseplate/tooling/scripts/layer-edges.test.ts",
	".baseplate/tooling/scripts/layer-edges.ts",
	".baseplate/tooling/scripts/sides.test.ts",
	".baseplate/tooling/scripts/sides.ts",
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
});

test("shared/ holds no file Renovate updates, which it updates in each base", () => {
	assert.deepEqual(sharedFiles(TEMPLATE).filter(isRenovateManaged), []);
});

test("a tooling file both templates have alike is in shared/, unless Renovate updates it", () => {
	const shared = new Set(sharedFiles(TEMPLATE));
	const luau = new Set(files("luau"));
	const unshared = files("typescript").filter(
		(file) =>
			luau.has(file) &&
			!shared.has(file) &&
			!isRenovateManaged(file) &&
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
