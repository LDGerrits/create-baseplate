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
const exe = spawnSync("mise", ["which", "r-interface"], { ...at, encoding: "utf8" }).stdout.trim();
time("r-interface --version", exe, ["--version"], at, 3);
const sweep = (name, more = {}, args = []) => {
	const ran = time(name, exe, ["sweep", "--rojo", "game.project.json", "--out", "build/try", "--viewport", "800x600", "--timeout", "60", ...args], { ...at, env: { ...env, ...more } }, 3);
	return ran;
};
const said = sweep("sweep", { R_INTERFACE_ENGINE_TIMINGS: "1", R_INTERFACE_VERBOSE: "1" });
console.log(said.stdout.slice(0, 3000), said.stderr.slice(0, 6000));
console.log(fs.readFileSync(path.join(dir, "build/try/report.json"), "utf8").slice(0, 6000));
sweep("sweep offline", {}, ["--offline"]);
sweep("sweep no png", {}, ["--no-png"]);
sweep("sweep vulkan", { WGPU_BACKEND: "vulkan" });
sweep("sweep dx12", { WGPU_BACKEND: "dx12" });
sweep("sweep gl", { WGPU_BACKEND: "gl" });
sweep("sweep scale 1", {}, ["--scale", "1"]);
sweep("sweep profile", {}, ["--profile"]);
sweep("sweep 4 jobs", {}, ["--jobs", "4"]);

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
