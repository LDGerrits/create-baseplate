import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { SHELL_TOOLS } from "./written.ts";

const CLAUDE = path.join(import.meta.dirname, "../../../.claude/settings.json");
const CODEX = path.join(import.meta.dirname, "../../../.codex/hooks.json");

// Claude Code runs shell commands through PowerShell on Windows, where a hook that names only Bash never fires.
test("Claude Code's hooks and allowed commands cover each of its shell tools", {
	skip: !fs.existsSync(CLAUDE) && "no Claude Code files",
}, () => {
	const settings = JSON.parse(fs.readFileSync(CLAUDE, "utf8")) as {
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

// Codex runs a hook's command with cmd or PowerShell on Windows, where the POSIX one can't run.
test("each Codex hook has a Windows command that starts the same hook", {
	skip: !fs.existsSync(CODEX) && "no Codex files",
}, () => {
	const config = JSON.parse(fs.readFileSync(CODEX, "utf8")) as {
		hooks: Record<string, { hooks: { command: string; commandWindows?: string }[] }[]>;
	};
	for (const [event, groups] of Object.entries(config.hooks)) {
		for (const { command, commandWindows } of groups.flatMap((group) => group.hooks)) {
			const hook = /\/\.agents\/hooks\/run" ([\w .-]+)$/.exec(command)?.[1];
			assert.ok(hook !== undefined, `${event}: ${command}`);
			assert.equal(commandWindows, `mise exec --quiet -- node .baseplate/tooling/hooks/${hook}`, event);
		}
	}
});
