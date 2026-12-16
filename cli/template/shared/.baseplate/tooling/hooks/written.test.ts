import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { changesTree, generatedWrites, SHELL_TOOLS } from "./written.ts";

const SETTINGS = path.join(import.meta.dirname, "../../../.claude/settings.json");

test("a shell edit of a generated file is reported, a generator's write isn't", () => {
	assert.equal(generatedWrites("sed -i 's/a/b/' game.project.json", ["game.project.json"]).length, 1);
	assert.match(generatedWrites("sed -i 's/a/b/' game.project.json", ["game.project.json"])[0] ?? "", /is generated/);
	assert.deepEqual(generatedWrites("mise run generate", ["game.project.json"]), []);
	assert.deepEqual(generatedWrites("sed -i 's/a/b/' src/a.luau", ["src/a.luau"]), []);
});

// Claude Code runs shell commands through PowerShell on Windows, where a hook that names only Bash never fires.
test("Claude Code's hooks and allowed commands cover each of its shell tools", {
	skip: !fs.existsSync(SETTINGS) && "no Claude Code files",
}, () => {
	const settings = JSON.parse(fs.readFileSync(SETTINGS, "utf8")) as {
		permissions: { allow: string[] };
		hooks: Record<string, { matcher?: string }[]>;
	};
	const shells = ["Bash", "PowerShell"];
	for (const shell of shells) assert.ok(SHELL_TOOLS.test(shell), shell);
	for (const event of ["PreToolUse", "PostToolUse"]) {
		for (const { matcher = "" } of settings.hooks[event] ?? []) {
			for (const shell of shells) assert.match(shell, new RegExp(`^(${matcher})$`), `${event}: ${matcher}`);
		}
	}
	const allowed = settings.permissions.allow;
	for (const rule of allowed.filter((one) => one.startsWith("Bash("))) {
		assert.ok(allowed.includes(rule.replace(/^Bash\(/, "PowerShell(")), rule);
	}
});

test("knows the git commands that bring in others' files, which the edit hook leaves alone", () => {
	for (const command of [
		"git checkout main",
		"git switch -c fix",
		"git pull --rebase",
		"git -C . merge origin/main",
		"git stash pop",
		"git restore src/a.ts",
		"git fetch && git rebase origin/main",
		"git reset --hard HEAD~1",
		"git cherry-pick abc123",
		"git revert HEAD",
		"git am fix.patch",
	]) {
		assert.equal(changesTree(command), true, command);
	}
	for (const command of [
		"git status",
		"git commit -m 'checkout the shop'",
		"git add -A",
		"git diff",
		"echo git checkout main",
		"sed -i 's/a/b/' src/a.ts",
	]) {
		assert.equal(changesTree(command), false, command);
	}
});
