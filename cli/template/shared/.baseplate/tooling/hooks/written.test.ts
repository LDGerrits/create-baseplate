import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { generatedWrites, SHELL_TOOLS } from "./written.ts";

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
