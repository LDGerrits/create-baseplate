import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { stampShell } from "./written.ts";

const TOOLING = path.join(import.meta.dirname, "..");
const skip = process.platform === "win32" && "mise and Biome are shell scripts here";

/** A game with the hooks, in which every mise command runs `mise`, Biome is slow and the edit hook has no time. */
function game(t: TestContext, mise = "echo boom\nexit 1", more: Record<string, string> = {}) {
	const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "edit-and-stop-")));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const tooling = path.join(root, ".baseplate", "tooling");
	for (const folder of ["hooks", "lib", "scripts"])
		fs.cpSync(path.join(TOOLING, folder), path.join(tooling, folder), { recursive: true });
	fs.mkdirSync(path.join(tooling, "node_modules"));
	fs.writeFileSync(path.join(tooling, "node_modules", ".modules.yaml"), "");
	fs.symlinkSync(path.join(TOOLING, "node_modules", "cross-spawn"), path.join(tooling, "node_modules", "cross-spawn"));
	const bin = path.join(root, "bin");
	fs.mkdirSync(bin);
	fs.writeFileSync(path.join(bin, "mise"), `#!/bin/sh\n${mise}\n`, { mode: 0o755 });
	fs.writeFileSync(
		path.join(bin, "biome"),
		'#!/bin/sh\nsleep ${BIOME_SECONDS:-5}\nfor file; do [ -f "$file" ] && echo "::error title=lint/x,file=$file,line=1::bad"; done\n',
		{ mode: 0o755 },
	);
	fs.writeFileSync(path.join(root, "mise.toml"), "");
	fs.writeFileSync(path.join(root, ".gitignore"), "node_modules\n");
	fs.mkdirSync(path.join(root, "src"));
	const env = { PATH: `${bin}:${process.env.PATH}`, HOME: root, BASEPLATE_EDIT_HOOK_MS: "1", ...more };
	spawnSync("git", ["init", "--quiet"], { cwd: root, env });
	const run = (hook: string, format: string, payload: object, more: Record<string, string> = {}) => {
		const input = JSON.stringify({ cwd: root, ...payload });
		return spawnSync(process.execPath, [path.join(tooling, "hooks", hook), format], {
			cwd: root,
			input,
			encoding: "utf8",
			env: { ...env, ...more },
		}).stdout;
	};
	return { root, run };
}

test("an edit hook that runs out of time says so, with what it has found", { skip }, (t) => {
	const { root, run } = game(t);
	const patch = "*** Begin Patch\n*** Update File: mise.toml\n*** Update File: src/a.json\n*** End Patch";
	fs.writeFileSync(path.join(root, "src", "a.json"), "{}\n");
	const said = (format: string) =>
		JSON.parse(run("edited.ts", format, { tool_name: "apply_patch", tool_input: { command: patch } }));
	const late = /isn't fully checked yet[\s\S]*`mise lock` failed/;
	assert.match(said("claude").hookSpecificOutput.additionalContext, late);
	assert.match(said("gemini").hookSpecificOutput.additionalContext, late);
	assert.match(said("copilot").additionalContext, late);
	assert.match(said("cursor").additional_context, late);
});

test("the first Studio call of a session names the skill for it, in each tool's format", { skip }, (t) => {
	const { root, run } = game(t);
	const skill = path.join(root, ".agents", "skills", "drive-studio");
	fs.mkdirSync(skill, { recursive: true });
	fs.writeFileSync(path.join(skill, "SKILL.md"), "");
	const input = { code: "return 1", studio_id: "x" };
	const call = (session_id: string) => ({
		session_id,
		tool_name: "mcp__Roblox_Studio__execute_luau",
		tool_input: input,
	});
	const names = /drive-studio\/SKILL\.md/;
	for (const format of ["claude", "codex", "gemini"]) {
		const { hookSpecificOutput } = JSON.parse(run("edited.ts", format, call(format)));
		assert.match(hookSpecificOutput.additionalContext, names, format);
	}
	const copilot = { sessionId: "copilot", toolName: "Roblox_Studio-execute_luau", toolArgs: JSON.stringify(input) };
	assert.match(JSON.parse(run("edited.ts", "copilot", copilot)).additionalContext, names);
	assert.equal(run("edited.ts", "claude", call("claude")), "", "a second call");
});

test("the stop hook sends back the session that wrote files, not one that only read", { skip }, (t) => {
	const { root, run } = game(t);
	const change = () => fs.appendFileSync(path.join(root, "src", "a.json"), "{}\n");
	const write = (session: string) => {
		change();
		run("edited.ts", "claude", {
			session_id: session,
			tool_name: "Write",
			tool_input: { file_path: path.join(root, "src", "a.json") },
		});
	};
	const stop = (session?: string) => run("check.ts", "claude", { session_id: session });
	const sentBack = /"decision":"block".*boom/;

	write("writer");
	assert.equal(stop("reader"), "");
	assert.match(stop("writer"), sentBack);
	change();
	assert.equal(stop("writer"), "", "what another wrote after its stop");

	stampShell(root);
	change();
	run("edited.ts", "cursor", { hook_event_name: "afterShellExecution", command: "echo {} >> src/a.json" });
	assert.match(stop("reader"), sentBack, "a write that names no session");
	change();
	assert.match(stop(), sentBack, "a stop that names no session");
});

test("a check that outlasts the stop hook goes on, and is no failure", { skip }, async (t) => {
	const { root, run } = game(t, 'case "$*" in *check.ts*) sleep 3; touch "$HOME/ended";; *) exit 1;; esac', {
		BASEPLATE_STOP_HOOK_SECONDS: "2",
	});
	fs.writeFileSync(path.join(root, "src", "a.json"), "{}\n");
	const stop = () => run("check.ts", "claude", {});
	assert.match(stop(), /"decision":"block".*still running after.*That is no failure/);
	assert.match(stop(), /^\{"systemMessage":"The agent stopped before/, "sent back again on the same files");
	while (!fs.existsSync(path.join(root, "ended"))) await new Promise((resolve) => setTimeout(resolve, 50));
});

test("the next edit checks what an edit hook had no time for, once", { skip }, (t) => {
	const { root, run } = game(t);
	const edit = (name: string, more: Record<string, string>, session = "one") => {
		fs.writeFileSync(path.join(root, "src", name), "{}\n");
		const file = path.join(root, "src", name);
		return run(
			"edited.ts",
			"gemini",
			{ session_id: session, tool_name: "write_file", tool_input: { file_path: file } },
			more,
		);
	};
	const inTime = { BIOME_SECONDS: "0", BASEPLATE_EDIT_HOOK_MS: "20000" };
	assert.match(edit("a.json", {}), /isn't fully checked yet/);
	assert.doesNotMatch(edit("other.json", inTime, "two"), /a\.json/, "another session's file");
	assert.match(
		edit("b.json", inTime),
		/an earlier hook had no time for: src\/a\.json.*src\/b\.json:1.*src\/a\.json:1/s,
	);
	assert.doesNotMatch(edit("b.json", inTime), /a\.json/);
});

test("a command that changed the hooks some way the guard can't read is told so, and only then", { skip }, (t) => {
	const { root, run } = game(t);
	// Without a record it is the template, whose tooling is edited in place.
	fs.writeFileSync(path.join(root, ".baseplate", "project.json"), '{"language":"luau"}\n');
	const guard = path.join(root, ".baseplate/tooling/hooks/tooling-writes.ts");
	const shell = (command: string, act: () => void) => {
		const payload = { tool_name: "Bash", tool_input: { command } };
		assert.equal(run("guard.ts", "claude", payload), "");
		act();
		return run("edited.ts", "claude", payload);
	};
	assert.equal(
		shell("ls", () => {}),
		"",
	);
	const said = shell("python3 fix.py", () => fs.appendFileSync(guard, "\n"));
	assert.match(said, /Changed while your command ran: \.baseplate\/tooling\/hooks\/tooling-writes\.ts\./);
	assert.equal(
		shell("ls", () => {}),
		"",
		"once",
	);
});
