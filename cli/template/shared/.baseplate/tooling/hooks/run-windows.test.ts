import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const SHIM = path.join(import.meta.dirname, "../../../.agents/hooks");
const system = process.env.SystemRoot ?? "C:\\Windows";
const shells = ["powershell.exe", "pwsh.exe"].filter(
	(shell) => spawnSync("where.exe", [shell], { stdio: "ignore" }).status === 0,
);

// A project with the shim, a hook that echoes what it gets and a guard that crashes, and a mise that
// runs what follows its `--`, as `mise exec` does.
function project() {
	const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "run-windows-")));
	fs.mkdirSync(path.join(dir, ".agents/hooks"), { recursive: true });
	for (const file of ["run", "run.cmd", "run-windows.ps1"]) {
		fs.copyFileSync(path.join(SHIM, file), path.join(dir, ".agents/hooks", file));
	}
	fs.mkdirSync(path.join(dir, ".baseplate/tooling/hooks"), { recursive: true });
	fs.writeFileSync(
		path.join(dir, ".baseplate/tooling/hooks/echo.ts"),
		'import fs from "node:fs";\nconst text = fs.readFileSync(0, "utf8");\nprocess.stdout.write(`${JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), text })}\\n✓\\n`);\n',
	);
	fs.writeFileSync(path.join(dir, ".baseplate/tooling/hooks/guard.ts"), "process.exit(1);\n");
	fs.mkdirSync(path.join(dir, "src"));
	const bin = path.join(dir, "bin");
	fs.mkdirSync(bin);
	fs.writeFileSync(
		path.join(bin, "mise.mjs"),
		'import { spawnSync } from "node:child_process";\nconst args = process.argv.slice(process.argv.indexOf("--") + 1);\nconst run = spawnSync(args[0] === "node" ? process.execPath : args[0], args.slice(1), { stdio: "inherit" });\nprocess.exit(run.status ?? 1);\n',
	);
	fs.writeFileSync(path.join(bin, "mise.cmd"), `@"${process.execPath}" "%~dp0mise.mjs" %*\r\n`);
	const home = path.join(dir, "home");
	fs.mkdirSync(home);
	const base = [
		path.join(system, "System32"),
		path.join(system, "System32", "WindowsPowerShell", "v1.0"),
		...(process.env.PATH ?? "").split(path.delimiter).filter((one) => /PowerShell[\\/]7/i.test(one)),
	];
	const env = (mise: boolean) => ({
		SystemRoot: system,
		ComSpec: path.join(system, "System32", "cmd.exe"),
		PATHEXT: process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD",
		TEMP: os.tmpdir(),
		TMP: os.tmpdir(),
		USERPROFILE: home,
		LOCALAPPDATA: home,
		ProgramData: home,
		PATH: (mise ? [bin, ...base] : base).join(path.delimiter),
	});
	return { dir, env };
}

// What Cursor and Gemini do: an unquoted relative command, through PowerShell, where Windows by
// default runs no script file.
const hook = (
	shell: string,
	{ dir, env }: ReturnType<typeof project>,
	command: string,
	payload: object | string,
	{ mise = true, cwd = dir } = {},
) => {
	const ran = spawnSync(
		shell,
		["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Restricted", "-Command", command],
		{
			cwd,
			input: Buffer.from(typeof payload === "string" ? payload : JSON.stringify(payload), "utf8"),
			env: env(mise),
		},
	);
	assert.equal(ran.status, 0, ran.stderr.toString());
	return ran.stdout;
};

for (const shell of shells) {
	test(`${shell} runs a hook through .agents/hooks/run from the project folder, its input and output byte for byte`, {
		skip: process.platform !== "win32" && "Windows only",
	}, (t) => {
		const game = project();
		t.after(() => fs.rmSync(game.dir, { recursive: true, force: true }));
		const payload = '{"tool_input":{"content":"é ✓ 日本 — done"}}';
		const out = hook(shell, game, ".agents/hooks/run echo.ts claude codex", payload);
		assert.ok(out.toString("utf8").endsWith("\n✓\n"), out.toString("utf8"));
		const seen = JSON.parse(out.toString("utf8").split("\n")[0] ?? "") as { args: string[]; cwd: string; text: string };
		assert.deepEqual(seen, { args: ["claude", "codex"], cwd: game.dir, text: payload });
		for (const page of [65001, 437]) {
			const there = hook(shell, game, `chcp ${page} > $null; .agents/hooks/run echo.ts claude codex`, payload);
			assert.equal(there.toString("utf8"), out.toString("utf8"), `in a console at code page ${page}`);
		}

		const inside = hook(shell, game, `& '${game.dir}\\.agents\\hooks\\run.cmd' echo.ts gemini`, payload, {
			cwd: path.join(game.dir, "src"),
		});
		assert.equal(JSON.parse(inside.toString("utf8").split("\n")[0] ?? "").cwd, game.dir, "from a subfolder");

		const cursor = { status: "completed", loop_count: 0, cursor_version: "2.1" };
		assert.equal(
			hook(shell, game, ".agents/hooks/run echo.ts claude", cursor).toString(),
			"",
			"Claude's copy in Cursor",
		);
		const timestamp = { tool_name: "x", tool_input: { body: { timestamp: 1 } } };
		assert.notEqual(hook(shell, game, ".agents/hooks/run echo.ts claude", timestamp).toString(), "");
	});
}

test("when the guard can't run in PowerShell, it still blocks Studio's live tools and publishing, and lets the rest through", {
	skip: process.platform !== "win32" && "Windows only",
}, (t) => {
	const game = project();
	t.after(() => fs.rmSync(game.dir, { recursive: true, force: true }));
	const guard = (format: string, payload: object, mise = true) =>
		hook("powershell.exe", game, `.agents/hooks/run guard.ts ${format}`, payload, { mise }).toString();
	const live = { tool_name: "mcp__Roblox_Studio__open_cloud_invoke", tool_input: {} };
	const publish = { tool_name: "Bash", tool_input: { command: "mise run publish" } };
	const ls = { tool_name: "Bash", tool_input: { command: "ls" } };
	assert.equal(JSON.parse(guard("claude", live)).hookSpecificOutput.permissionDecision, "deny");
	assert.equal(JSON.parse(guard("claude", publish)).hookSpecificOutput.permissionDecision, "deny");
	assert.equal(JSON.parse(guard("cursor", live)).permission, "deny");
	assert.equal(JSON.parse(guard("gemini", live)).decision, "deny");
	const copilot = { toolName: "bash", toolArgs: '{"command":"mise run publish"}' };
	assert.equal(JSON.parse(guard("copilot", copilot)).permissionDecision, "deny");
	assert.equal(guard("claude", ls), "");
	assert.equal(JSON.parse(guard("claude", live, false)).hookSpecificOutput.permissionDecision, "deny", "without mise");
	assert.equal(guard("claude", ls, false), "", "without mise");
	assert.equal(hook("powershell.exe", game, ".agents/hooks/run echo.ts cursor", ls, { mise: false }).toString(), "");
});
