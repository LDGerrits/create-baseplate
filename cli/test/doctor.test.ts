import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { render, runDoctor, summary } from "../src/commands/doctor/doctor-command.ts";
import type { Check } from "../src/domain/doctor/check.ts";
import { diagnose } from "../src/domain/doctor/diagnose.ts";
import type { Host } from "../src/domain/doctor/host.ts";
import { agentCheck, miseCheck, nodeCheck, platformCheck, windowsDriveProblem } from "../src/domain/doctor/machine.ts";
import { findStudio, studioChecks } from "../src/domain/doctor/studio.ts";
import { CLI, create, tempDir, test } from "./helpers.ts";

const RANGE = ">=22.12";

function machine(
	over: Partial<Host> = {},
	files: Record<string, string[]> = {},
	programs: Record<string, string> = {},
): Host {
	return {
		platform: "linux",
		arch: "x64",
		env: {},
		home: "/home/me",
		nodeVersion: "24.1.0",
		exists: (file) =>
			file in files ||
			Object.entries(files).some(([dir, names]) =>
				names.some((name) => file === `${dir}${dir.includes("\\") ? "\\" : "/"}${name}`),
			),
		readDir: (dir) => files[dir] ?? [],
		isWsl: () => false,
		run: (command) => {
			const out = programs[command];
			return out === undefined ? { status: 1, stdout: "" } : { status: 0, stdout: out };
		},
		findMise: () => ({ found: true }),
		hasGitIdentity: () => true,
		agentTools: () => ["claude"],
		...over,
	};
}
const GIT = { git: "git version 2.43.0\n", mise: "2026.11.8 linux-x64\n" };

const statuses = (checks: Check[]) => Object.fromEntries(checks.map((check) => [check.id, check.status]));

test("a ready machine passes every check, and each line names its check", () => {
	const checks = diagnose(machine({}, {}, GIT), tempDir(), RANGE);
	assert.deepEqual(statuses(checks), {
		node: "ok",
		platform: "ok",
		git: "ok",
		"git-identity": "ok",
		mise: "ok",
		agents: "ok",
		studio: "ok",
	});
	assert.equal(summary(checks), "Everything is ready (7 checks).");
});

test("Node older than engines fails, and says what to install", () => {
	const old = nodeCheck(machine({ nodeVersion: "20.11.1" }), RANGE);
	assert.equal(old.status, "fail");
	assert.match(old.message, /Node 20\.11\.1 is too old: create-baseplate needs 22\.12 or newer/);
	assert.ok(old.fix?.includes("nodejs.org"));
	assert.equal(nodeCheck(machine({ nodeVersion: "22.11.0" }), RANGE).status, "fail");
	assert.equal(nodeCheck(machine({ nodeVersion: "22.12.0" }), RANGE).status, "ok");
	assert.equal(nodeCheck(machine({ nodeVersion: "20.0.0" }), "*").status, "ok", "a range that isn't >= is not judged");
});

test("an unsupported platform fails", () => {
	const check = platformCheck(machine({ arch: "arm64" }));
	assert.equal(check.status, "fail");
	assert.match(check.message, /no build for linux-arm64/);
});

test("without git doctor says how to install it for the platform, and a missing identity is a warning", () => {
	const none = diagnose(machine({}, {}, { mise: "1" }), tempDir(), RANGE);
	const git = none.find((check) => check.id === "git");
	assert.equal(git?.status, "fail");
	assert.equal(git?.fix, "sudo apt-get install git (or your distribution's package manager)");
	assert.equal(
		diagnose(machine({ platform: "darwin" }, {}, { mise: "1" }), tempDir(), RANGE).find((c) => c.id === "git")?.fix,
		"xcode-select --install",
	);

	const anon = diagnose(machine({ hasGitIdentity: () => false }, {}, GIT), tempDir(), RANGE);
	const identity = anon.find((check) => check.id === "git-identity");
	assert.equal(identity?.status, "warn");
	assert.match(identity?.fix ?? "", /user\.name .*user\.email/);
});

test("mise missing fails with the install command; found off the PATH warns with how to put it on", () => {
	const missing = miseCheck(machine({ findMise: () => ({ found: false }) }));
	assert.deepEqual([missing.status, missing.fix], ["fail", "curl https://mise.run | sh, then open a new terminal"]);
	assert.equal(
		miseCheck(machine({ findMise: () => ({ found: false }), platform: "win32" })).fix,
		"winget install jdx.mise, then open a new terminal",
	);

	const off = miseCheck(machine({ findMise: () => ({ found: true, addedToPath: "/home/me/.local/bin" }) }, {}, GIT));
	assert.equal(off.status, "warn");
	assert.match(
		off.message,
		/mise 2026\.11\.8 is installed in \/home\/me\/\.local\/bin, which this terminal doesn't search/,
	);
	assert.match(off.fix ?? "", /mise activate bash/);
});

test("agent tools are named, and none is a warning", () => {
	assert.equal(
		agentCheck(machine({ agentTools: () => ["claude", "codex"] })).message,
		"Agent tools: Claude Code, Codex",
	);
	const none = agentCheck(machine({ agentTools: () => [] }));
	assert.equal(none.status, "warn");
	assert.match(none.fix ?? "", /--agents claude,codex,cursor,copilot,gemini/);
});

test("Studio is looked for where Windows, macOS and WSL keep it, and the Rojo plugin among its plugins", () => {
	const win = machine(
		{ platform: "win32", env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" } },
		{
			"C:\\Users\\me\\AppData\\Local\\Roblox\\Versions": ["version-1"],
			"C:\\Users\\me\\AppData\\Local\\Roblox\\Versions\\version-1": ["RobloxStudioBeta.exe"],
			"C:\\Users\\me\\AppData\\Local\\Roblox\\Plugins": ["RojoManagedPlugin.rbxm"],
		},
	);
	assert.equal(findStudio(win).installed, true);
	assert.deepEqual(
		studioChecks(win).map((check) => check.status),
		["ok", "ok"],
	);

	const mac = machine({ platform: "darwin" }, { "/Applications/RobloxStudio.app": [] });
	const [studio, plugin] = studioChecks(mac);
	assert.equal(studio?.status, "ok");
	assert.equal(plugin?.status, "warn");
	assert.match(plugin?.message ?? "", /\/home\/me\/Documents\/Roblox\/Plugins/);
	assert.match(plugin?.fix ?? "", /rojo plugin install/);

	const wsl = machine(
		{ isWsl: () => true },
		{
			"/mnt/c/Users": ["Public", "me"],
			"/mnt/c/Users/me/AppData/Local/Roblox/Versions": ["version-1"],
			"/mnt/c/Users/me/AppData/Local/Roblox/Versions/version-1": ["RobloxStudioBeta.exe"],
			"/mnt/c/Users/me/AppData/Local/Roblox/Plugins": [],
		},
	);
	const checks = studioChecks(wsl);
	assert.match(checks[0]?.message ?? "", /\/mnt\/c\/Users\/me\/AppData\/Local\/Roblox/);
	assert.match(checks[1]?.fix ?? "", /Windows' Studio/);

	const absent = studioChecks(machine({ platform: "darwin" }));
	assert.equal(absent.length, 1);
	assert.equal(absent[0]?.status, "warn");
	assert.match(absent[0]?.fix ?? "", /create\.roblox\.com/);
	assert.equal(studioChecks(machine({ isWsl: () => true }))[0]?.status, "warn");
});

test("in a game, doctor adds the game's own checks and drops the ones the machine made", () => {
	const dir = tempDir();
	const made = create(dir, "game", "--language", "luau", "--no-git");
	assert.equal(made.status, 0, made.stdout + made.stderr);
	const game = path.join(dir, "game");
	const reply = JSON.stringify({
		ok: false,
		checks: [
			{ id: "git", status: "ok", message: "git 2.43.0" },
			{ id: "tools", status: "fail", message: "Tools not installed: rojo.", fix: "mise install" },
		],
	});
	const calls: string[] = [];
	const host = machine(
		{
			exists: (file) => fs.existsSync(file),
			run: (command, args) => {
				calls.push([command, ...args].join(" "));
				if (command === "mise" && args[0] === "trust") return { status: 0, stdout: `${game}: trusted\n` };
				if (command === "mise" && args[0] === "exec") return { status: 1, stdout: reply };
				return { status: 0, stdout: command === "git" ? GIT.git : GIT.mise };
			},
		},
		{},
	);
	const checks = diagnose(host, game, RANGE);
	assert.equal(checks.filter((check) => check.id === "git").length, 1);
	const tools = checks.find((check) => check.id === "tools");
	assert.deepEqual([tools?.status, tools?.fix], ["fail", "mise install"]);
	assert.ok(calls.includes("mise exec -- node .baseplate/tooling/scripts/doctor.ts --json"));

	const untrusted = machine(
		{
			exists: (file) => fs.existsSync(file),
			run: (command, args) =>
				command === "mise" && args[0] === "trust"
					? { status: 0, stdout: `${game}: untrusted\n` }
					: { status: 0, stdout: "x" },
		},
		{},
	);
	const trust = diagnose(untrusted, game, RANGE).find((check) => check.id === "trust");
	assert.equal(trust?.status, "fail");
	assert.match(trust?.fix ?? "", / setup$/, "nothing is installed yet, which setup does");
	fs.mkdirSync(path.join(game, ".baseplate/tooling/node_modules"), { recursive: true });
	fs.writeFileSync(path.join(game, ".baseplate/tooling/node_modules/.modules.yaml"), "");
	assert.equal(diagnose(untrusted, game, RANGE).find((check) => check.id === "trust")?.fix, "mise trust");

	const garbled = machine({ exists: (file) => fs.existsSync(file), run: () => ({ status: 0, stdout: "no json" }) }, {});
	assert.equal(diagnose(garbled, game, RANGE).find((check) => check.id === "game")?.status, "warn");

	const plain = diagnose(host, tempDir(), RANGE);
	assert.ok(
		!plain.some((check) => check.id === "game" || check.id === "tools"),
		"a folder that isn't a game gets the machine's checks alone",
	);
});

test("the text puts a fix under each problem, and only a failure makes the exit code 1", (t) => {
	const lines: string[] = [];
	t.mock.method(console, "log", (line: string) => lines.push(line));
	const warned: Check[] = [
		{ id: "a", status: "ok", message: "Node 24.1.0" },
		{ id: "b", status: "warn", message: "git has no name and email.", fix: "git config --global user.name x" },
	];
	assert.equal(
		stripVTControlCharacters(render(warned)),
		"✓ Node 24.1.0\n! git has no name and email.\n    fix: git config --global user.name x\n\n1 warning, 1 ok.",
	);
	assert.equal(runDoctor(RANGE, ["--json"], tempDir(), machine({ hasGitIdentity: () => false }, {}, GIT)), 0);
	assert.equal(runDoctor(RANGE, ["--json"], tempDir(), machine({}, {}, {})), 1);
	const json = JSON.parse(lines.at(-1) ?? "{}") as { ok: boolean; checks: Check[] };
	assert.equal(json.ok, false);
	assert.equal(json.checks.find((check) => check.id === "mise")?.status, "ok");
	assert.equal(json.checks.find((check) => check.id === "git")?.status, "fail");
	assert.equal(runDoctor(RANGE, ["extra"], tempDir(), machine()), 1);
});

const run = (cwd: string, ...args: string[]) => spawnSync("node", [CLI, ...args], { cwd, encoding: "utf8" });

test("create-baseplate doctor runs, lists in help, and ./doctor still creates a folder of that name", () => {
	const dir = tempDir();
	const result = run(dir, "doctor", "--json");
	const report = JSON.parse(result.stdout) as { ok: boolean; checks: Check[] };
	assert.equal(result.status, report.ok ? 0 : 1);
	assert.ok(report.checks.some((check) => check.id === "node"));
	assert.match(run(dir, "doctor", "--help").stdout, /^Usage: create-baseplate doctor/);
	assert.match(run(dir, "help").stdout, /doctor +check this machine/);

	const typo = run(dir, "doctr", "--json");
	assert.equal(typo.status, 2);
	assert.match(JSON.parse(typo.stdout).error, /did you mean node \S+index\.js doctor\?/);
	assert.ok(!fs.existsSync(path.join(dir, "doctr")));

	const made = create(dir, "./doctor", "--language", "luau", "--no-git");
	assert.equal(made.status, 0, made.stdout + made.stderr);
	assert.ok(fs.existsSync(path.join(dir, "doctor", ".baseplate", "project.json")));
});

test("a game on a Windows drive is slow from WSL alone", () => {
	const wsl = { isWsl: () => true };
	assert.match(windowsDriveProblem(wsl, "/mnt/c/games/shop") ?? "", /^\/mnt\/c\/games\/shop is on a Windows drive/);
	assert.equal(windowsDriveProblem(wsl, "/home/ada/games/shop"), undefined);
	assert.equal(windowsDriveProblem(wsl, "/mnt/data/shop"), undefined, "a disk of WSL's own");
	assert.equal(windowsDriveProblem({ isWsl: () => false }, "/mnt/c/games/shop"), undefined);
});
