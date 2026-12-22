// Temporary: times the loop in a new game, and starts PowerShell in several environments.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [mode, language] = process.argv.slice(2);
const win = process.platform === "win32";
const env = { ...process.env, CI: "", GITHUB_ACTIONS: "" };
const time = (name, command, args, options = {}, times = 1) => {
	const took = [];
	let ran;
	for (let i = 0; i < times; i++) {
		const start = performance.now();
		ran = spawnSync(command, args, { encoding: "utf8", env, timeout: 400_000, ...options });
		took.push(((performance.now() - start) / 1000).toFixed(2));
	}
	console.log(`TIME ${name}: ${took.join(" ")} s, exit ${ran.status} ${ran.error?.message ?? ""}`);
	return ran;
};
const processes = () =>
	win
		? spawnSync(
				"powershell.exe",
				[
					"-NoProfile",
					"-Command",
					"Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(node|mise|sh|bash|r-|luau|sloptor|biome|lune|rojo|stylua|selene)' } | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.Name) $($_.CommandLine)\" }",
				],
				{ encoding: "utf8" },
			).stdout.split(/\r?\n/)
		: spawnSync("ps", ["-eo", "pid,ppid,args"], { encoding: "utf8" })
				.stdout.split("\n")
				.filter((line) => /coin-rush|mise|r-engine|r-interface|r-object|lsp/.test(line));
const show = (title, lines) => console.log(`== ${title}\n${lines.map((line) => line.slice(0, 260)).join("\n")}`);

const games = path.join(os.homedir(), "games");
fs.mkdirSync(games, { recursive: true });
const cli = path.resolve("cli/dist/index.js");
const created = time("create", process.execPath, [cli, "coin-rush", "--language", language, "--agents", "all", "--json"], { cwd: games });
console.log(created.stdout.split("\n").at(-2)?.slice(0, 200), created.stderr.slice(-300));
const dir = path.join(games, "coin-rush");
const at = { cwd: dir };
console.log(`cpus ${os.cpus().length}, ${os.cpus()[0]?.model}`);
time("check --all", "mise", ["run", "check", "--all"], at, 2);
time("ui", "mise", ["run", "ui"], at, 2);
const verbose = time("check --all --verbose", "mise", ["run", "check", "--all", "--verbose"], at);
console.log(verbose.stdout.split("\n").filter((line) => /^[✓✗!]/.test(line)).join("\n"));

const ask = (shell, hook, payload, options = {}) => {
	const command = `.agents/hooks/run ${hook} claude`;
	const ran = time(
		`${shell} ${hook}`,
		shell,
		shell === "sh" ? ["-c", command] : ["-NoProfile", "-Command", command],
		{ cwd: dir, input: JSON.stringify({ ...payload, cwd: dir }), ...options },
		options.times ?? 1,
	);
	console.log(ran.stdout.slice(0, 200));
	return ran;
};
const shells = win ? ["sh", "powershell.exe"] : ["sh"];
const folder = path.join(dir, "src", "shared", "probe");
const file = path.join(folder, language === "typescript" ? "probe.ts" : "Probe.luau");
fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(file, language === "typescript" ? "let total = 2;\nexport const sum: string = total;\n" : "--!strict\nlocal total: string = 2\nreturn total\n");
for (const shell of shells) {
	ask(shell, "guard.ts", { tool_name: "Bash", tool_input: { command: "mise run publish" } }, { times: 4 });
	ask(shell, "edited.ts", { tool_name: "Write", tool_input: { file_path: file } }, { times: 4 });
}

// The stop hook in a game whose own check never ends, on a file that passes.
fs.writeFileSync(file, language === "typescript" ? "export const sum = 3;\n" : "--!strict\nreturn 3\n");
const processes = () =>
	win
		? spawnSync("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CommandLine)\" }"], { encoding: "utf8" }).stdout.split(/\r?\n/)
		: spawnSync("ps", ["-eo", "pid,ppid,args"], { encoding: "utf8" }).stdout.split("\n");
fs.appendFileSync(path.join(dir, "mise.toml"), '\n[tasks.check]\nrun = "node -e \\"setInterval(() => {}, 717)\\""\n');
spawnSync("mise", ["trust", "--quiet"], at);
const stuck = ask("sh", "check.ts", { hook_event_name: "Stop" });
console.log("STUCK", stuck.status, stuck.stdout.slice(0, 600));
console.log(`LEFT ${processes().filter((line) => /717|coin-rush|baseplate.tooling/.test(line) && !/try\.mjs/.test(line)).map((line) => line.slice(0, 200)).join("\n")}`);
