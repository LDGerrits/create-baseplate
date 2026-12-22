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

if (mode === "shells") {
	const system = process.env.SystemRoot;
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "try-home-"));
	const base = {
		SystemRoot: system,
		ComSpec: path.join(system, "System32", "cmd.exe"),
		PATHEXT: process.env.PATHEXT,
		TEMP: os.tmpdir(),
		TMP: os.tmpdir(),
		USERPROFILE: home,
		LOCALAPPDATA: home,
		ProgramData: home,
		PATH: [path.join(system, "System32"), path.join(system, "System32", "WindowsPowerShell", "v1.0")].join(";"),
	};
	const start = (name, more, args = ["-NoProfile", "-NonInteractive", "-Command", "exit 0"]) =>
		time(name, "powershell.exe", args, { env: { ...base, ...more } }, 3);
	start("bare", {});
	for (const key of ["ProgramData", "LOCALAPPDATA", "USERPROFILE", "PSModulePath", "APPDATA", "ProgramFiles", "SystemDrive", "windir", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS"])
		start(`with ${key}`, { [key]: process.env[key] });
	start("restricted", {}, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Restricted", "-Command", "exit 0"]);
	start("bypass file", {}, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "exit 0"]);
	time("full environment", "powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "exit 0"], { env: process.env }, 3);
	process.exit(0);
}

const games = path.join(os.homedir(), "games");
fs.mkdirSync(games, { recursive: true });
const cli = path.resolve("cli/dist/index.js");
const created = time("create", process.execPath, [cli, "coin-rush", "--language", language, "--agents", "all", "--json"], { cwd: games });
console.log(created.stdout.split("\n").at(-2)?.slice(0, 200), created.stderr.slice(-300));
const dir = path.join(games, "coin-rush");
const at = { cwd: dir };
time("node", "node", ["-e", "0"], at, 3);
time("mise --version", "mise", ["--version"], at, 3);
time("mise exec node", "mise", ["exec", "--quiet", "--", "node", "-e", "0"], at, 3);
time("sh", "sh", ["-c", ":"], at, 3);
time("git status", "git", ["status", "--short"], at, 3);
if (win) time("powershell", "powershell.exe", ["-NoProfile", "-Command", "exit 0"], at, 3);
time("generate", "mise", ["run", "--quiet", "generate"], at, 3);
time("check --all", "mise", ["run", "check", "--all"], at, 3);
time("check, unchanged", "mise", ["run", "check"], at, 3);
console.log(time("check --all --verbose", "mise", ["run", "check", "--all", "--verbose"], at).stdout.split("\n").filter((line) => /^[✓✗]/.test(line)).join("\n"));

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
show("before the stop hook", processes());
ask("sh", "check.ts", { hook_event_name: "Stop" });
show("after the stop hook", processes());
fs.writeFileSync(file, language === "typescript" ? "export const sum: string = 3;\n" : "--!strict\nlocal total: string = 3\nreturn total\n");
ask("sh", "check.ts", { hook_event_name: "Stop" }, { env: process.env });
show("after the stop hook with CI set", processes());

// The hook killed at a time limit, as an agent tool would.
const slow = language === "typescript" ? "export const sum = 3;\n" : "--!strict\nreturn 3\n";
fs.writeFileSync(file, slow);
const child = spawn("sh", ["-c", ".agents/hooks/run check.ts claude"], { cwd: dir, env, stdio: ["pipe", "pipe", "pipe"] });
child.stdin.end(JSON.stringify({ hook_event_name: "Stop", cwd: dir }));
const started = performance.now();
child.on("close", () => console.log(`CLOSED after ${((performance.now() - started) / 1000).toFixed(2)} s`));
setTimeout(() => {
	console.log("KILL");
	child.kill();
	setTimeout(() => show("1 s after the kill", processes()), 1000);
	setTimeout(() => {
		show("20 s after the kill", processes());
		process.exit(0);
	}, 20_000);
}, 2500);
