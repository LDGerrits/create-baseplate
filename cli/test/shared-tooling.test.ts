import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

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
	".baseplate/tooling/scripts/assets.ts",
	".baseplate/tooling/scripts/dev.ts",
	".baseplate/tooling/tasks.toml",
	// The TypeScript game adds typescript-language-server, which the Claude plugin of roblox-ts runs.
	".baseplate/tooling/package.json",
	".baseplate/tooling/pnpm-lock.yaml",
	".baseplate/tooling/hooks/edited.ts",
	".baseplate/tooling/hooks/guard.ts",
	".baseplate/tooling/hooks/hooks.test.ts",
	".baseplate/tooling/hooks/project.test.ts",
	".baseplate/tooling/hooks/project.ts",
	".baseplate/tooling/hooks/written.test.ts",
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
	".baseplate/tooling/scripts/each-place.ts",
	".baseplate/tooling/scripts/game-project.ts",
	".baseplate/tooling/scripts/layer-edges.test.ts",
	".baseplate/tooling/scripts/layer-edges.ts",
	".baseplate/tooling/scripts/pre-commit.ts",
	".baseplate/tooling/scripts/setup.ts",
	".baseplate/tooling/scripts/sides.test.ts",
	".baseplate/tooling/scripts/sides.ts",
	".baseplate/tooling/scripts/source-rules.test.ts",
	".baseplate/tooling/scripts/source-rules.ts",
	".baseplate/tooling/scripts/test.ts",
	".baseplate/tooling/scripts/test/jest.luau",
	".baseplate/tooling/scripts/ui.ts",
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

test("a tooling file both templates have is the same in both, unless it differs by language", () => {
	const luau = new Set(files("luau"));
	const read = (language: string, file: string) => fs.readFileSync(path.join(TEMPLATE, language, "base", file), "utf8");
	const drifted = files("typescript").filter(
		(file) => luau.has(file) && !BY_LANGUAGE.has(file) && read("typescript", file) !== read("luau", file),
	);
	assert.deepEqual(drifted, [], "copy the change to the other template, or list the file as differing by language");
});
