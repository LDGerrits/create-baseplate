import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { SHELL_TOOLS } from "./payload.ts";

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

const CURSOR = path.join(import.meta.dirname, "../../../.cursor/hooks.json");
const GEMINI = path.join(import.meta.dirname, "../../../.gemini/settings.json");
const COPILOT = path.join(import.meta.dirname, "../../../.github/hooks/checks.json");
const TASKS = path.join(import.meta.dirname, "../tasks.toml");

// One command for both shells: sh runs the shim, which is executable, and PowerShell runs run.cmd
// beside it. Through the shim the guard fails closed without mise.
test("Cursor's, Gemini's and Copilot's hooks run .agents/hooks/run, in sh and in PowerShell", () => {
	const hookCommand = /^\.agents\/hooks\/run [\w-]+\.ts (cursor|gemini|copilot)$/;
	if (fs.existsSync(CURSOR)) {
		const config = JSON.parse(fs.readFileSync(CURSOR, "utf8")) as { hooks: Record<string, { command: string }[]> };
		for (const [event, list] of Object.entries(config.hooks)) {
			for (const { command } of list) assert.match(command, hookCommand, event);
		}
	}
	if (fs.existsSync(GEMINI)) {
		const config = JSON.parse(fs.readFileSync(GEMINI, "utf8")) as {
			hooks: Record<string, { hooks: { command: string }[] }[]>;
		};
		for (const [event, groups] of Object.entries(config.hooks)) {
			for (const { command } of groups.flatMap((group) => group.hooks)) assert.match(command, hookCommand, event);
		}
	}
	if (fs.existsSync(COPILOT)) {
		const config = JSON.parse(fs.readFileSync(COPILOT, "utf8")) as {
			hooks: Record<string, { bash: string; powershell: string }[]>;
		};
		for (const [event, list] of Object.entries(config.hooks)) {
			for (const { bash, powershell } of list) {
				assert.match(powershell, hookCommand, event);
				assert.equal(bash, `sh ${powershell}`, event);
			}
		}
	}
	const shim = path.join(import.meta.dirname, "../../../.agents/hooks/run");
	if (fs.existsSync(shim) && process.platform !== "win32") assert.notEqual(fs.statSync(shim).mode & 0o111, 0);
});

// Which of its edit tools Copilot has depends on the model.
test("Copilot's hooks run for each tool it edits files with", {
	skip: !fs.existsSync(COPILOT) && "no Copilot files",
}, () => {
	const { hooks } = JSON.parse(fs.readFileSync(COPILOT, "utf8")) as { hooks: Record<string, { matcher?: string }[]> };
	for (const event of ["preToolUse", "postToolUse"]) {
		for (const { matcher = "" } of hooks[event] ?? []) {
			for (const tool of ["create", "edit", "str_replace_editor", "apply_patch"])
				assert.match(tool, new RegExp(`^(?:${matcher})$`), event);
		}
	}
});

test("the hook after a tool runs for Studio's tools, and in Claude Code for no other tool that holds a name", () => {
	const events: [string, string, string][] = [
		[CLAUDE, "PostToolUse", "mcp__Roblox_Studio__"],
		[CODEX, "PostToolUse", "mcp__Roblox_Studio__"],
		[GEMINI, "AfterTool", "mcp_Roblox_Studio_"],
		[COPILOT, "postToolUse", "Roblox_Studio-"],
	];
	for (const [file, event, prefix] of events.filter(([file]) => fs.existsSync(file))) {
		const { hooks } = JSON.parse(fs.readFileSync(file, "utf8")) as { hooks: Record<string, { matcher?: string }[]> };
		const matcher = hooks[event]?.[0]?.matcher ?? "";
		for (const tool of ["execute_luau", "start_stop_play", "screen_capture"])
			assert.match(`${prefix}${tool}`, new RegExp(`^(?:${matcher})$`), file);
		if (file === CLAUDE) assert.doesNotMatch("TodoWrite", new RegExp(matcher));
	}
});

// Codex runs a hook's command with cmd or PowerShell on Windows, from the folder it started in,
// where the POSIX one can't run: mise finds the project from there, and runs the task in its folder.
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
			assert.equal(commandWindows, `mise run hook ${hook}`, event);
		}
	}
	assert.match(fs.readFileSync(TASKS, "utf8"), /^\[hook\]\n(?:\w+ = .*\n)*raw = true$/m);
});
