import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { UpdateDeps } from "../lib/updates.ts";
import {
	type Check,
	checkKnownCheck,
	checkOffCheck,
	type DoctorHost,
	envCheck,
	findStudio,
	generatedCheck,
	gitBashCheck,
	gitCheck,
	hooksCheck,
	kitToolsCheck,
	packagesCheck,
	platformCheck,
	rbxMergeCheck,
	render,
	runChecks,
	studioChecks,
	studioMcpCheck,
	summary,
	toolsCheck,
	trustCheck,
	updateCheck,
} from "./doctor.ts";

type Replies = Record<string, { status?: number; stdout?: string }>;

const write = (dir: string, file: string, text = "") => {
	fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	fs.writeFileSync(path.join(dir, file), text);
};

function setup(replies: Replies = {}, over: Partial<DoctorHost> = {}) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "doctor-"));
	const root = path.join(dir, "game");
	const home = path.join(dir, "home");
	fs.mkdirSync(root);
	fs.mkdirSync(home);
	const calls: string[] = [];
	const host: DoctorHost = {
		platform: "linux",
		arch: "x64",
		env: {},
		home,
		root,
		mainRoot: undefined,
		// Not this machine's own Studio.
		exists: (file) => !file.startsWith("/Applications/") && fs.existsSync(file),
		readFile: (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined),
		readDir: (folder) => (fs.existsSync(folder) ? fs.readdirSync(folder) : []),
		isWsl: () => false,
		run: (command, args) => {
			const line = [command, ...args].join(" ");
			calls.push(line);
			const reply = replies[line];
			return { status: reply === undefined ? 1 : (reply.status ?? 0), stdout: reply?.stdout ?? "" };
		},
		log: () => {},
		...over,
	};
	return { host, root, home, dir, calls, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("the platform is one the offline tools have builds for", () => {
	const { host, done } = setup();
	assert.equal(platformCheck(host).status, "ok");
	const arm = platformCheck({ ...host, arch: "arm64" });
	assert.equal(arm.status, "fail");
	assert.match(arm.message, /linux-arm64/);
	assert.ok(arm.fix);
	done();
});

test("on Windows, Claude Code without Git Bash warns that its hooks fail, with the install command", () => {
	const { host, root, done } = setup();
	write(root, ".claude/settings.json", "{}");
	const files = new Set<string>();
	const windows = (replies: Replies, env: NodeJS.ProcessEnv = {}): DoctorHost => ({
		...host,
		platform: "win32",
		home: "C:\\Users\\ada",
		env,
		exists: (file) => files.has(file) || file === path.join(root, ".claude", "settings.json"),
		run: (command, args) => {
			const reply = replies[[command, ...args].join(" ")];
			return { status: reply === undefined ? 1 : (reply.status ?? 0), stdout: reply?.stdout ?? "" };
		},
	});
	const claude = { "claude --version": { stdout: "2.1.0 (Claude Code)" } };
	assert.equal(gitBashCheck(host), undefined, "not on Windows");
	assert.equal(gitBashCheck(windows({})), undefined, "no Claude Code");

	const missing = gitBashCheck(
		windows({ ...claude, "git --exec-path": { stdout: "C:/Tools/Git/mingw64/libexec/git-core\n" } }),
	);
	assert.equal(missing?.status, "warn");
	assert.match(missing?.message ?? "", /Git Bash isn't installed/);
	assert.match(missing?.fix ?? "", /winget install Git\.Git/);
	files.add("C:\\Users\\ada\\.local\\bin\\claude.exe");
	assert.equal(gitBashCheck(windows({}))?.status, "warn", "Claude Code's installer puts it off the PATH");

	files.add("C:\\Tools\\Git\\bin\\bash.exe");
	const beside = gitBashCheck(windows({ "git --exec-path": { stdout: "C:/Tools/Git/mingw64/libexec/git-core\n" } }));
	assert.equal(beside?.status, "ok", "beside the git on the PATH");
	assert.equal(gitBashCheck(windows({}, { CLAUDE_CODE_GIT_BASH_PATH: "C:\\Tools\\Git\\bin\\bash.exe" }))?.status, "ok");
	files.add("C:\\Program Files\\Git\\bin\\bash.exe");
	assert.equal(gitBashCheck(windows({}))?.status, "ok", "where Git for Windows installs");

	assert.equal(gitBashCheck({ ...windows(claude), exists: () => false }), undefined, "no Claude Code files");
	done();
});

test("git missing fails with the install command, and a missing identity warns with the two commands", () => {
	const none = setup();
	const [missing] = gitCheck(none.host);
	assert.equal(missing?.status, "fail");
	assert.equal(missing?.fix, "sudo apt-get install git (or your distribution's package manager)");
	assert.equal(gitCheck({ ...none.host, platform: "win32" })[0]?.fix, "winget install Git.Git");

	const anon = setup({ "git --version": { stdout: "git version 2.43.0\n" } });
	const [installed, identity] = gitCheck(anon.host);
	assert.equal(installed?.message, "git 2.43.0");
	assert.equal(identity?.status, "warn");
	assert.match(identity?.fix ?? "", /user\.name .*user\.email/);

	const known = setup({
		"git --version": { stdout: "git version 2.43.0\n" },
		"git config --get user.name": { stdout: "Me\n" },
		"git config --get user.email": { stdout: "me@example.com\n" },
	});
	assert.equal(gitCheck(known.host)[1]?.status, "ok");
	const fromEnv = setup(
		{ "git --version": { stdout: "git version 2.43.0\n" } },
		{ env: { GIT_AUTHOR_NAME: "Me", GIT_AUTHOR_EMAIL: "me@example.com" } },
	);
	assert.equal(gitCheck(fromEnv.host)[1]?.status, "ok");
});

test("an untrusted folder fails with mise trust", () => {
	const untrusted = setup({ "mise trust --show": { stdout: "/x/game: untrusted\n" } });
	assert.deepEqual([trustCheck(untrusted.host).status, trustCheck(untrusted.host).fix], ["fail", "mise trust"]);
	const trusted = setup({ "mise trust --show": { stdout: "/x/game: trusted\n" } });
	assert.equal(trustCheck(trusted.host).status, "ok");
});

test("tools mise lists as missing fail with mise install", () => {
	const missing = setup({
		"mise ls --missing --json": {
			stdout: JSON.stringify({ "github:rojo-rbx/rojo": [{}], "aqua:Kampfkarren/selene": [{}] }),
		},
	});
	const check = toolsCheck(missing.host);
	assert.equal(check.status, "fail");
	assert.equal(check.message, "Tools not installed: rojo-rbx/rojo, Kampfkarren/selene.");
	assert.equal(check.fix, "mise install");
	assert.equal(toolsCheck(setup({ "mise ls --missing --json": { stdout: "{}" } }).host).status, "ok");
	assert.equal(toolsCheck(setup().host).status, "warn");
});

test("packages are missing when the tooling's node_modules is empty, and, in a Luau game, a realm's folder", () => {
	const game = setup();
	assert.equal(packagesCheck(game.host).status, "fail");
	assert.equal(packagesCheck(game.host).message, "Packages not installed: .baseplate/tooling/node_modules.");
	write(game.root, ".baseplate/tooling/node_modules/.cache/hook.json", "{}");
	assert.equal(packagesCheck(game.host).status, "fail", "a hook's cache isn't an install");
	write(game.root, ".baseplate/tooling/node_modules/.modules.yaml");
	assert.equal(packagesCheck(game.host).status, "ok");

	write(
		game.root,
		"wally.toml",
		'[package]\nname = "local/game"\n\n[dependencies]\nSignal = "sleitnick/signal@=2.0.3"\n\n[dev-dependencies]\nJest = "jsdotlua/jest@=3.10.0"\n',
	);
	const wally = packagesCheck(game.host);
	assert.equal(wally.status, "fail");
	assert.equal(wally.message, "Packages not installed: Packages, DevPackages.");
	assert.equal(wally.fix, "mise run install");
	write(game.root, "Packages/Signal.lua");
	write(game.root, "DevPackages/_Index/.keep");
	assert.equal(
		packagesCheck(game.host).message,
		"Packages not installed: DevPackages.",
		"a folder without its package",
	);
	write(game.root, "DevPackages/Jest.lua");
	assert.equal(packagesCheck(game.host).status, "ok");
	game.done();
});

test("each place needs the project file the generate task writes", () => {
	const single = setup();
	assert.equal(generatedCheck(single.host).message, "Generated files missing: game.project.json.");
	write(single.root, "game.project.json", "{}");
	assert.equal(generatedCheck(single.host).status, "ok");

	const multi = setup();
	write(multi.root, "projects/lobby/game.project.json", "{}");
	write(multi.root, "projects/game/default.project.json", "{}");
	write(multi.root, "projects/common/src/a.ts");
	const check = generatedCheck(multi.host);
	assert.equal(check.message, "Generated files missing: projects/game/game.project.json.");
	assert.equal(check.fix, "mise run generate");

	const full = setup();
	write(
		full.root,
		".baseplate/project.json",
		JSON.stringify({ language: "typescript", start: "starter", addOns: { managed: "full" } }),
	);
	write(full.root, "game.project.json", "{}");
	assert.equal(generatedCheck(full.host).message, "Generated files missing: src/world.d.ts.");
	write(full.root, "tsconfig.json", '{ "compilerOptions": { "rootDir": "code" } }');
	assert.equal(generatedCheck(full.host).message, "Generated files missing: code/world.d.ts.");
});

test("a one-place game whose map stays in Studio builds from its own project file", () => {
	const partial = setup();
	write(
		partial.root,
		".baseplate/project.json",
		JSON.stringify({ language: "luau", start: "starter", addOns: { managed: "partial" } }),
	);
	write(partial.root, "default.project.json", "{}");
	assert.equal(generatedCheck(partial.host).status, "ok");
});

test("steps the project turned off are named, with the command that shows what they report", () => {
	const none = setup();
	write(none.root, "package.json", "{}");
	assert.equal(checkOffCheck(none.host), undefined);
	const some = setup();
	write(
		some.root,
		".baseplate/project.json",
		JSON.stringify({
			language: "luau",
			check: { off: { analyze: "failing when adopted", selene: "failing when adopted" } },
		}),
	);
	const check = checkOffCheck(some.host);
	assert.equal(check?.status, "warn");
	assert.match(check?.message ?? "", /analyze \(failing when adopted\), selene \(failing when adopted\)/);
	assert.match(check?.fix ?? "", /check --include-off/);
});

test("problems the check lets through are counted by step", () => {
	const { host, root } = setup();
	write(root, ".baseplate/project.json", JSON.stringify({ language: "luau" }));
	assert.equal(checkKnownCheck(host), undefined);
	write(
		root,
		".baseplate/project.json",
		JSON.stringify({ language: "luau", check: { known: { analyze: { "src/a.luau": 2, "src/b.luau": 1 } } } }),
	);
	const check = checkKnownCheck(host);
	assert.equal(check?.status, "warn");
	assert.match(check?.message ?? "", /analyze \(3 in 2 files\)/);
	assert.match(check?.fix ?? "", /check --include-off/);
});

test("the commit hook is on when core.hooksPath is .githooks", () => {
	assert.equal(hooksCheck(setup().host)?.status, "warn");
	const off = setup({ "git rev-parse --show-prefix": { stdout: "\n" } });
	assert.deepEqual([hooksCheck(off.host)?.status, hooksCheck(off.host)?.fix], ["warn", "mise run install"]);
	const on = setup({
		"git rev-parse --show-prefix": { stdout: "\n" },
		"git config --get core.hooksPath": { stdout: ".githooks\n" },
	});
	assert.equal(hooksCheck(on.host)?.status, "ok");
	const mainRoot = path.join(on.dir, "main");
	write(on.root, ".githooks/pre-commit");
	write(mainRoot, ".githooks/pre-commit");
	const inFull = (checkout: string) =>
		hooksCheck({
			...on.host,
			mainRoot,
			run: (_, args) => ({ status: 0, stdout: args[0] === "config" ? path.join(checkout, ".githooks") : "" }),
		});
	assert.equal(inFull(on.root)?.status, "ok");
	assert.deepEqual([inFull(mainRoot)?.status, inFull(mainRoot)?.fix], ["warn", "mise run install"]);
	assert.match(inFull(mainRoot)?.message ?? "", /hooks of the main checkout/);
	assert.equal(inFull(on.dir)?.fix, "git config core.hooksPath .githooks", "someone else's, which install leaves");
	const inside = setup({ "git rev-parse --show-prefix": { stdout: "game/\n" } });
	assert.equal(hooksCheck(inside.host)?.status, "ok");
});

test("a project given only the tools has no commit hook or merge driver to warn about", () => {
	const game = setup({
		"git rev-parse --show-prefix": { stdout: "\n" },
		"git rev-parse --git-dir": { stdout: ".git\n" },
	});
	write(game.root, ".baseplate/project.json", JSON.stringify({ language: "luau", adopted: "tools" }));
	write(game.root, "mise.toml", '[tools]\n"github:kennethloeffler/rbx-merge" = "0.2.0"\n');
	assert.equal(hooksCheck(game.host), undefined);
	assert.equal(rbxMergeCheck(game.host), undefined);
	game.done();
});

test("a roblox-ts project's packages are installed when its package manager says so", () => {
	const game = setup();
	write(game.root, ".baseplate/tooling/node_modules/.modules.yaml");
	write(game.root, ".baseplate/project.json", JSON.stringify({ language: "typescript" }));
	write(game.root, "package.json", JSON.stringify({ packageManager: "npm@10.0.0" }));
	write(game.root, "node_modules/.cache/x", "");
	assert.equal(packagesCheck(game.host).message, "Packages not installed: node_modules.");
	write(game.root, "node_modules/.package-lock.json", "{}");
	assert.equal(packagesCheck(game.host).status, "ok");
	game.done();
});

test("rbx-merge's driver must exist and be the pinned tool's", () => {
	const none = setup();
	assert.equal(rbxMergeCheck(none.host), undefined, "a game that doesn't use rbx-merge has nothing to check");
	const game = setup();
	write(game.root, "mise.toml", '[tools]\n"github:kennethloeffler/rbx-merge" = "0.2.0"\n');
	const tool = path.join(game.dir, "rbx-merge").replaceAll("\\", "/");
	write(game.dir, "rbx-merge");
	const replies = (driver: string): Replies => ({
		"git rev-parse --git-dir": { stdout: ".git\n" },
		"git config --get merge.rbxdom.driver": { stdout: driver },
		"mise which rbx-merge": { stdout: `${tool}\n` },
	});
	const set = (driver: string) => setup(replies(driver), { root: game.root }).host;
	assert.equal(rbxMergeCheck(set(`${tool} merge --base %O`))?.status, "ok");
	assert.equal(rbxMergeCheck(set(""))?.status, "warn");
	assert.equal(rbxMergeCheck(set(`${game.dir}/gone merge --base %O`))?.fix, "mise run install");
	write(game.dir, "old");
	assert.match(rbxMergeCheck(set(`${game.dir}/old merge --base %O`))?.message ?? "", /no longer the pinned one/);
	game.done();
});

const EXAMPLE = `ROBLOX_OPEN_CLOUD_API_KEY=
ROBLOX_UNIVERSE_ID=
ROBLOX_PLACE_ID=
ROBLOX_PUBLISH_API_KEY=
ROBLOX_PUBLISH_PLACE_ID=
`;

test("a task whose keys are only partly set in .env is named, with the keys, and values are never shown", () => {
	const game = setup();
	write(game.root, ".env.example", EXAMPLE);
	assert.match(envCheck(game.host)[0]?.message ?? "", /No keys in \.env/);

	write(
		game.root,
		".env",
		"ROBLOX_OPEN_CLOUD_API_KEY=hunter2-secret\nROBLOX_PUBLISH_API_KEY=\nROBLOX_PUBLISH_PLACE_ID=5\n",
	);
	const checks = envCheck(game.host);
	assert.deepEqual(
		checks.map((check) => check.id),
		["env-test:engine", "env-publish"],
	);
	assert.match(checks[0]?.message ?? "", /mise run test:engine needs ROBLOX_PLACE_ID, ROBLOX_UNIVERSE_ID/);
	assert.ok(!JSON.stringify(checks).includes("hunter2"));

	write(game.root, ".env", "ROBLOX_OPEN_CLOUD_API_KEY=a\nROBLOX_UNIVERSE_ID=1\nROBLOX_PLACE_ID=2\n");
	const set = envCheck(game.host);
	assert.equal(set.length, 1);
	assert.equal(set[0]?.message, ".env sets the keys for mise run test:engine");

	write(game.root, ".env.example", `${EXAMPLE}ROBLOX_ASSET_DELIVERY_API_KEY=\n`);
	write(game.root, ".env", "ROBLOX_ASSET_DELIVERY_API_KEY=a\n");
	assert.equal(envCheck(game.host)[0]?.message, ".env sets the keys for mise run play");
	game.done();
});

test("a worktree reads the main checkout's .env, and the environment counts too", () => {
	const main = setup();
	const worktree = setup({}, { mainRoot: main.root });
	write(worktree.root, ".env.example", EXAMPLE);
	write(main.root, ".env", "ROBLOX_OPEN_CLOUD_API_KEY=a\n");
	assert.equal(envCheck(worktree.host).filter((check) => check.status === "warn").length, 1);
	const withEnv = { ...worktree.host, env: { ROBLOX_UNIVERSE_ID: "1", ROBLOX_PLACE_ID: "2" } };
	assert.equal(envCheck(withEnv)[0]?.status, "ok");
});

test("Studio is found on Windows, macOS and under WSL, and its plugin by file name", () => {
	const win = setup({}, { platform: "win32" });
	const roblox = "C:\\Users\\me\\AppData\\Local\\Roblox";
	const winHost: DoctorHost = {
		...win.host,
		env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" },
		readDir: (dir) =>
			dir === `${roblox}\\Versions` ? ["version-abc"] : dir === `${roblox}\\Plugins` ? ["Rojo.rbxm"] : [],
		exists: (file) => file === `${roblox}\\Versions\\version-abc\\RobloxStudioBeta.exe`,
	};
	assert.equal(findStudio(winHost).installed, true);
	assert.match(studioChecks(winHost)[1]?.message ?? "", /Rojo\.rbxm/);

	const mac = setup({}, { platform: "darwin" });
	const none = studioChecks(mac.host);
	assert.equal(none[0]?.status, "warn");
	assert.match(none[0]?.fix ?? "", /create\.roblox\.com/);
	const installed = { ...mac.host, exists: (file: string) => file === "/Applications/RobloxStudio.app" };
	const [studio, plugin] = studioChecks(installed);
	assert.equal(studio?.status, "ok");
	assert.equal(plugin?.status, "warn");
	assert.equal(plugin?.fix, "mise x -- rojo plugin install");
	write(mac.home, "Documents/Roblox/Plugins/RojoManagedPlugin.rbxm");
	assert.equal(studioChecks(installed)[1]?.status, "ok");

	const read = `rbx-merge textconv ${path.join(mac.home, "Documents/Roblox/Plugins/RojoManagedPlugin.rbxm")}`;
	const withPlugin = (version: string) => {
		const replies: Replies = {
			[read]: { stdout: `  Folder "Rojo"\n    StringValue "Version"\n      Value = "${version}"\n` },
			"rojo --version": { stdout: "Rojo 7.7.1\n" },
		};
		const run: DoctorHost["run"] = (command, args) => {
			const reply = replies[[command, ...args].join(" ")];
			return { status: reply === undefined ? 1 : 0, stdout: reply?.stdout ?? "" };
		};
		return studioChecks({ ...installed, run })[1];
	};
	assert.equal(withPlugin("7.7.1")?.status, "ok");
	const old = withPlugin("7.5.1");
	assert.equal(old?.status, "warn");
	assert.match(old?.message ?? "", /version 7\.5\.1 and this game's Rojo is 7\.7\.1/);
	assert.equal(old?.fix, "mise x -- rojo plugin install, then restart Studio");

	const linux = setup();
	assert.equal(studioChecks(linux.host)[0]?.status, "ok");
	assert.match(studioChecks(linux.host)[0]?.message ?? "", /doesn't run on Linux/);
});

test("from WSL, Studio is the Windows install under /mnt/c", () => {
	const game = setup();
	const users = "/mnt/c/Users";
	const roblox = `${users}/me/AppData/Local/Roblox`;
	const files = new Map<string, string[]>([
		[users, ["Public", "me"]],
		[`${roblox}/Versions`, ["version-abc"]],
		[`${roblox}/Plugins`, ["ForgePlugin.rbxm"]],
	]);
	const host: DoctorHost = {
		...game.host,
		isWsl: () => true,
		readDir: (dir) => files.get(dir) ?? [],
		exists: (file) => file === `${roblox}/Versions/version-abc/RobloxStudioBeta.exe`,
	};
	const [studio, plugin] = studioChecks(host);
	assert.equal(studio?.status, "ok");
	assert.match(studio?.message ?? "", /\/mnt\/c\/Users\/me\/AppData\/Local\/Roblox/);
	assert.match(plugin?.message ?? "", /ForgePlugin\.rbxm/);
	assert.equal(studioChecks({ ...host, readDir: () => [] })[0]?.status, "warn");
});

test("Studio's MCP server is checked for the installed agent tools the game was made for", () => {
	const mac = setup(
		{ "claude --version": {}, "claude mcp get Roblox_Studio": { status: 1 }, "claude plugin list": {} },
		{ platform: "darwin" },
	);
	const host = {
		...mac.host,
		exists: (file: string) =>
			file === "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP" || mac.host.exists(file),
	};
	write(mac.root, ".baseplate/project.json", JSON.stringify({ language: "luau", agents: ["claude", "cursor"] }));
	const missing = studioMcpCheck(host);
	assert.equal(missing?.status, "warn");
	assert.equal(missing?.message, "Studio's MCP server isn't registered with Claude Code.");
	assert.equal(missing?.fix, "mise run install");

	const registered = setup({ "claude --version": {}, "claude mcp get Roblox_Studio": {} }, { platform: "darwin" });
	write(registered.root, ".baseplate/project.json", JSON.stringify({ language: "luau", agents: ["claude", "cursor"] }));
	write(registered.home, ".cursor/mcp.json", JSON.stringify({ mcpServers: { Roblox_Studio: {} } }));
	const both = {
		...registered.host,
		exists: (file: string) => file === "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP" || fs.existsSync(file),
	};
	assert.equal(studioMcpCheck(both)?.message, "Studio's MCP server is registered with Claude Code, Cursor");
	assert.equal(
		studioMcpCheck({ ...both, env: { CI: "true" } }),
		undefined,
		"setup registers nothing on CI, so nothing to check",
	);
	assert.equal(studioMcpCheck(mac.host), undefined, "without Studio there is no server to register");
});

test("a game with everything in place passes, one line each, and a failure makes the exit code 1", () => {
	const game = setup({
		"git --version": { stdout: "git version 2.43.0\n" },
		"git config --get user.name": { stdout: "Me\n" },
		"git config --get user.email": { stdout: "me@example.com\n" },
		"mise --version": { stdout: "2026.11.8 linux-x64\n" },
		"mise trust --show": { stdout: "/x: trusted\n" },
		"mise ls --missing --json": { stdout: "{}" },
		"git rev-parse --show-prefix": { stdout: "\n" },
		"git config --get core.hooksPath": { stdout: ".githooks\n" },
	});
	write(game.root, ".baseplate/tooling/node_modules/.modules.yaml");
	write(game.root, "game.project.json", "{}");
	const checks = runChecks(game.host);
	assert.deepEqual(
		checks.filter((check) => check.status !== "ok"),
		[],
	);
	assert.equal(summary(checks), `Everything is ready (${checks.length} checks).`);
	assert.equal(render(checks).split("\n").length, checks.length + 2);

	const broken = [
		...checks,
		{ id: "tools", status: "fail", message: "Tools not installed: rojo.", fix: "mise install" } satisfies Check,
	];
	assert.match(render(broken), /✗ Tools not installed: rojo\.\n {4}fix: mise install/);
	assert.equal(summary(broken), `1 failed, ${checks.length} ok.`);
	assert.equal(summary([{ id: "a", status: "warn", message: "m", fix: "f" }]), "1 warning, 0 ok.");
	game.done();
});

test("without mise the tool checks are left out, and mise is what fails", () => {
	const game = setup({ "git --version": { stdout: "git version 2.43.0\n" } });
	const checks = runChecks(game.host);
	const ids = checks.map((check) => check.id);
	assert.ok(ids.includes("mise") && !ids.includes("trust") && !ids.includes("tools"));
	assert.equal(
		checks.find((check) => check.id === "mise")?.fix,
		"curl https://mise.run | sh, then open a new terminal",
	);
});

test("kit tools: fails where mise.toml pins a tool the tooling runs at another version, and says how to move it", () => {
	const { host, root } = setup();
	assert.equal(kitToolsCheck(host), undefined, "no tooling, nothing to say");
	write(root, ".baseplate/project.json", JSON.stringify({ language: "luau" }));
	write(root, ".baseplate/tooling/kit-tools.json", JSON.stringify({ "github:rojo-rbx/rojo": "7.7.1" }));
	write(root, "mise.toml", '[tools]\n"github:rojo-rbx/rojo" = "7.7.1"\n');
	assert.equal(kitToolsCheck(host)?.status, "ok");
	write(root, "mise.toml", '[tools]\n"github:rojo-rbx/rojo" = "7.8.0"\n');
	const check = kitToolsCheck(host);
	assert.equal(check?.status, "fail");
	assert.match(check?.message ?? "", /rojo-rbx\/rojo at 7\.8\.0.*7\.7\.1/);
	assert.match(check?.fix ?? "", /mise run upgrade/);
	write(root, ".baseplate/project.json", JSON.stringify({ language: "luau", adopted: "agents" }));
	assert.equal(kitToolsCheck(host), undefined, "a project that existed before Baseplate keeps its own pins");
});

test("update: warns where a newer create-baseplate is out, with the command that moves the game, and not in CI", async () => {
	const { root } = setup();
	write(root, ".baseplate/project.json", JSON.stringify({ version: "0.3.0" }));
	const deps = (env: Record<string, string>): UpdateDeps => ({
		env,
		now: () => 0,
		latest: async () => "0.4.0",
		changelog: async () => "",
		git: () => "",
	});
	const check = await updateCheck(root, deps({}));
	assert.equal(check?.status, "warn");
	assert.match(check?.message ?? "", /0\.4\.0 is out.*0\.3\.0/);
	assert.equal(check?.fix, "mise run upgrade");
	assert.equal(await updateCheck(root, deps({ CI: "1" })), undefined);
});
