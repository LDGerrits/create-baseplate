import assert from "node:assert/strict";
import { test } from "node:test";
import { guardReason } from "./guard.ts";
import { KILLS_BY_NAME } from "./kills.ts";

const settings = {
	managed: "full",
	multiPlace: false,
	template: false,
	packageManager: "pnpm",
	compiler: "sloptor",
	adopted: false,
} as const;
const reason = (command: string) =>
	guardReason({ tool_name: "Bash", tool_input: { command } }, "/game", "/game", settings);

test("a process picked by its name, a pattern or a port isn't killed", () => {
	for (const command of [
		"pkill node",
		'pkill -9 -f "RobloxStudio.*jest"',
		"killall RobloxStudio",
		"sudo killall -9 rojo",
		"mise run check; pkill -f check.ts",
		"cd /tmp && pkill -f run.sh",
		'bash -c "pkill -f forge"',
		"pgrep -f forge | xargs kill",
		"ps aux | grep rojo | awk '{print $2}' | xargs -r kill -9",
		"lsof -ti:34872 | xargs kill",
		"kill $(pgrep -f 'rojo serve')",
		"kill -9 `pidof RobloxStudio`",
		"kill -TERM $(lsof -t -i :3000)",
		'for p in $(pgrep -f "check.ts|test.ts"); do kill $p; done',
		'pgrep -f "git commit" | while read p; do kill $p; done',
		"pid=$(pgrep -f dev.ts); kill $pid",
		"fuser -k 34872/tcp",
		"taskkill /F /IM RobloxStudioBeta.exe",
		"taskkill //F //IM rojo.exe",
		'taskkill /FI "IMAGENAME eq node.exe"',
		"Stop-Process -Name rojo -Force",
		'powershell -Command "Get-Process RobloxStudioBeta | Stop-Process"',
		"kill -Name node",
	]) {
		assert.equal(reason(command), KILLS_BY_NAME, command);
	}
});

test("a process the agent has the pid of is, and looking for one is", () => {
	for (const command of [
		"kill 4121",
		"kill -9 4121 4122",
		"mise run dev & pid=$!; sleep 5; kill $pid",
		"kill $!",
		"kill %1",
		"kill $(cat build/server.pid)",
		"kill $(jobs -p)",
		"kill -0 $(pgrep -f check.ts) && echo running",
		"pgrep -fl rojo",
		"ps -ef | grep rojo",
		"lsof -ti:34872",
		"kill $pid; ps -p $pid",
		"pkill -P $$",
		"kill $(pgrep -P $$)",
		"pkill -0 -f check.ts",
		"killall -l",
		"taskkill /PID 4121 /T /F",
		"Stop-Process -Id 4121",
		"Get-Process -Id 4121 | Stop-Process",
		'git commit -m "Say why pkill -f is refused"',
		"rg 'killall|pkill' docs",
	]) {
		assert.equal(reason(command), undefined, command);
	}
});
