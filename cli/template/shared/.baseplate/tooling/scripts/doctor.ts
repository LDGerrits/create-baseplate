// `mise run doctor`: what in this game is ready and, for each problem, the command that fixes it.
// Every check is a function of a Host, so the tests give it a machine of their own. It exits with 1
// when a check fails, not for a warning.
import path from "node:path";
import util from "node:util";
import {
	gameProjectOf,
	gameRoot,
	gameSettings,
	type PackageManager,
	packageManagerOf,
	readRecord,
	wallyPackages,
	worldTypesOf,
} from "../lib/game.ts";
import { knownSummary, readCheckKnown, readCheckOff } from "../lib/rules.ts";
import { KIT_TOOLS_FIX, kitToolPinned, kitToolsDriftIn } from "../lib/tool-pins.ts";
import { findUpdate, UPGRADE_COMMAND, type UpdateDeps, updateMessage } from "../lib/updates.ts";
import { hooksOf } from "./hooks-path.ts";
import { wslLocalAppData } from "./studio.ts";
import { type Host, realHost, SERVER, studioLauncher } from "./studio-mcp.ts";
import { mainCheckout } from "./worktree.ts";

type Status = "ok" | "warn" | "fail";

export interface Check {
	id: string;
	status: Status;
	message: string;
	fix?: string;
}

export interface DoctorHost extends Host {
	arch: string;
	root: string;
	/** The game's main checkout, when `root` is a worktree of it. */
	mainRoot: string | undefined;
}

const SUPPORTED = ["linux-x64", "darwin-arm64", "win32-x64"];
/** The files Rojo's Studio plugin is installed as: by `rojo plugin install`, by hand, or by rbx-forge. */
const PLUGIN_FILES = ["RojoManagedPlugin.rbxm", "Rojo.rbxm", "Rojo.rbxmx", "ForgePlugin.rbxm"];
const ROJO_DOCS = "https://rojo.space/docs/v7/getting-started/installation/";

const ok = (id: string, message: string): Check => ({ id, status: "ok", message });
const warn = (id: string, message: string, fix: string): Check => ({ id, status: "warn", message, fix });
const fail = (id: string, message: string, fix: string): Check => ({ id, status: "fail", message, fix });

const miseInstall = (platform: string) =>
	platform === "win32" ? "winget install jdx.mise" : "curl https://mise.run | sh";

const realDoctorHost = (root: string): DoctorHost => ({
	...realHost,
	arch: process.arch,
	root,
	mainRoot: mainCheckout(root),
});

const git = (host: DoctorHost, ...args: string[]) => host.run("git", args, host.root);

export function platformCheck(host: DoctorHost): Check {
	const here = `${host.platform}-${host.arch}`;
	if (SUPPORTED.includes(here)) return ok("platform", `Platform: ${here}`);
	return fail(
		"platform",
		`${here} isn't supported: r-engine, r-object and rbx-merge have no build for it.`,
		"Use Linux (or WSL) on x64, macOS on Apple silicon, or Windows on x64.",
	);
}

export function gitCheck(host: DoctorHost): Check[] {
	const version = host.run("git", ["--version"]);
	if (version.status !== 0) {
		const install =
			host.platform === "win32"
				? "winget install Git.Git"
				: host.platform === "darwin"
					? "xcode-select --install"
					: "sudo apt-get install git (or your distribution's package manager)";
		return [fail("git", "git isn't installed.", install)];
	}
	const has = (key: string, variable: string) =>
		(host.env[variable] ?? "") !== "" || git(host, "config", "--get", key).stdout.trim() !== "";
	const identity =
		has("user.name", "GIT_AUTHOR_NAME") && has("user.email", "GIT_AUTHOR_EMAIL")
			? ok("git-identity", "git knows who commits")
			: warn(
					"git-identity",
					"git has no name and email, so it can't commit.",
					'git config --global user.name "Your Name" && git config --global user.email "you@example.com"',
				);
	return [ok("git", version.stdout.trim().replace(/^git version /, "git ")), identity];
}

export function gitBashCheck(host: DoctorHost): Check | undefined {
	if (host.platform !== "win32" || !host.exists(path.join(host.root, ".claude", "settings.json"))) return undefined;
	const native = path.win32.join(host.home, ".local", "bin", "claude.exe");
	if (host.run("claude", ["--version"]).status !== 0 && !host.exists(native)) return undefined;
	// Where Claude Code looks for Git Bash; git's exec path is <Git>/mingw64/libexec/git-core.
	const execPath = host.run("git", ["--exec-path"]);
	const found = [
		host.env.CLAUDE_CODE_GIT_BASH_PATH,
		"C:\\Program Files\\Git\\bin\\bash.exe",
		"C:\\Program Files (x86)\\Git\\bin\\bash.exe",
		execPath.status === 0 ? path.win32.resolve(execPath.stdout.trim(), "../../../bin/bash.exe") : undefined,
	].find((file) => file !== undefined && file !== "" && host.exists(file));
	if (found !== undefined) return ok("git-bash", `Claude Code runs the hooks in Git Bash (${found})`);
	return warn(
		"git-bash",
		"Claude Code runs its hooks in Git Bash on Windows, and Git Bash isn't installed: in PowerShell they fail, and a failed guard blocks the agent's shell commands and edits.",
		"winget install Git.Git, then restart Claude Code",
	);
}

function miseCheck(host: DoctorHost): Check {
	const version = host.run("mise", ["--version"]);
	if (version.status === 0) return ok("mise", `mise ${version.stdout.trim().split(/\s+/)[0]}`);
	return fail(
		"mise",
		"mise isn't installed, or isn't on this shell's PATH.",
		`${miseInstall(host.platform)}, then open a new terminal`,
	);
}

export function trustCheck(host: DoctorHost): Check {
	const shown = host.run("mise", ["trust", "--show"], host.root);
	if (shown.status === 0 && /:\s*untrusted\s*$/m.test(shown.stdout)) {
		return fail("trust", "mise doesn't trust this folder, so it won't run its tasks.", "mise trust");
	}
	return ok("trust", "mise trusts this folder");
}

export function toolsCheck(host: DoctorHost): Check {
	const listed = host.run("mise", ["ls", "--missing", "--json"], host.root);
	let missing: string[] | undefined;
	try {
		missing = Object.keys(JSON.parse(listed.stdout) as Record<string, unknown>);
	} catch {}
	if (listed.status !== 0 || missing === undefined) {
		return warn("tools", "Couldn't ask mise which tools are installed.", "mise install");
	}
	if (missing.length === 0) return ok("tools", "The pinned tools are installed");
	const names = missing.map((name) => name.replace(/^[a-z]+:/, ""));
	return fail("tools", `Tools not installed: ${names.join(", ")}.`, "mise install");
}

/**
 * The file pnpm and npm write in node_modules once they have installed there. The hooks make a node_modules
 * of their own, with only a cache in it; for yarn and bun, anything else will do.
 */
const INSTALLED: Partial<Record<PackageManager, string>> = { pnpm: ".modules.yaml", npm: ".package-lock.json" };

export function packagesCheck(host: DoctorHost): Check {
	const at = (...parts: string[]) => path.join(host.root, ...parts);
	const missing = [] as string[];
	if (!host.exists(at(".baseplate/tooling/node_modules", ".modules.yaml")))
		missing.push(".baseplate/tooling/node_modules");
	const pkg = host.readFile(at("package.json"));
	if (readRecord(host.root)?.language === "typescript" && pkg !== undefined) {
		let field: unknown;
		try {
			field = (JSON.parse(pkg) as { packageManager?: unknown }).packageManager;
		} catch {}
		const { manager } = packageManagerOf(host.root, field);
		const marker = INSTALLED[manager];
		const installed =
			marker === undefined
				? host.readDir(at("node_modules")).some((entry) => entry !== ".cache")
				: host.exists(at("node_modules", marker));
		if (!installed) missing.push("node_modules");
	}
	const wally = host.readFile(at("wally.toml"));
	const gone = wallyPackages(wally ?? "").filter((file) => !host.exists(at(file)));
	missing.push(...new Set(gone.map((file) => path.dirname(file))));
	if (missing.length === 0) return ok("packages", "Packages are installed");
	return fail("packages", `Packages not installed: ${missing.join(", ")}.`, "mise run install");
}

function placeFolders(host: DoctorHost): string[] {
	const projects = path.join(host.root, "projects");
	if (!host.exists(projects)) return [host.root];
	return host
		.readDir(projects)
		.filter((name) => name !== "common" && !name.startsWith("."))
		.sort()
		.map((name) => path.join(projects, name));
}

export function generatedCheck(host: DoctorHost): Check {
	const settings = gameSettings(host.root);
	const typed = settings.managed === "full" && settings.compiler !== "none";
	const missing = placeFolders(host)
		.map((place) => path.relative(host.root, place).replaceAll("\\", "/") || ".")
		.flatMap((dir) => [
			path.posix.join(dir, gameProjectOf(host.root, dir)),
			...(typed ? [worldTypesOf(host.root, dir)] : []),
		])
		.filter((file) => !host.exists(path.join(host.root, file)));
	if (missing.length === 0) return ok("generated", "The generated files are there");
	return fail("generated", `Generated files missing: ${missing.join(", ")}.`, "mise run generate");
}

export function checkOffCheck(host: DoctorHost): Check | undefined {
	const off = Object.entries(readCheckOff(host.root));
	if (off.length === 0) return undefined;
	return warn(
		"check-off",
		`The check leaves out ${off.map(([step, why]) => `${step} (${why})`).join(", ")}, turned off in .baseplate/project.json's check.off. Until they are back on, what they cover isn't checked.`,
		"mise run check --include-off shows what they report; fix it, then delete the step's line from check.off in .baseplate/project.json",
	);
}

export function checkKnownCheck(host: DoctorHost): Check | undefined {
	const known = readCheckKnown(host.root);
	if (Object.keys(known).length === 0) return undefined;
	return warn(
		"check-known",
		`The check lets through problems recorded in .baseplate/project.json's check.known: ${knownSummary(known)}. More than that in a file fails.`,
		"mise run check --include-off shows them; as you fix them, lower or delete their counts in .baseplate/project.json",
	);
}

export function kitToolsCheck(host: DoctorHost): Check | undefined {
	const drift = kitToolsDriftIn(host.root, host.readFile);
	if (drift === undefined) return undefined;
	if (drift.length === 0) return ok("kit-tools", "The tools Baseplate's tooling runs are at its versions");
	return fail("kit-tools", `${drift.map(kitToolPinned).join("; ")}.`, KIT_TOOLS_FIX);
}

export async function updateCheck(root: string, deps?: UpdateDeps): Promise<Check | undefined> {
	const update = await findUpdate(root, deps);
	return update === undefined ? undefined : warn("update", `${updateMessage(update)}.`, UPGRADE_COMMAND);
}

const toolsOnly = (host: DoctorHost) => readRecord(host.root)?.adopted === "tools";

/** A project given only the tools has no commit hook, and no clone setup to install rbx-merge's driver. */
export function hooksCheck(host: DoctorHost): Check | undefined {
	if (toolsOnly(host)) return undefined;
	const prefix = git(host, "rev-parse", "--show-prefix");
	if (prefix.status !== 0) {
		return warn(
			"hooks",
			"This folder isn't a git repository, so no commit hook runs the check.",
			"git init && mise run install",
		);
	}
	if (prefix.stdout.trim() !== "")
		return ok("hooks", "The game isn't at the root of its repository, so it sets no commit hook");
	const hooksPath = git(host, "config", "--get", "core.hooksPath").stdout.trim();
	const hooks = hooksOf(hooksPath, host.root, host.mainRoot);
	if (hooks === "own") return ok("hooks", "The commit hook runs the check");
	if (hooks === "main") {
		return warn(
			"hooks",
			`Commits in this worktree run the hooks of the main checkout (${host.mainRoot}), and not its own.`,
			"mise run install",
		);
	}
	if (hooksPath !== "") {
		return warn(
			"hooks",
			`Git runs the hooks in ${hooksPath}, so Baseplate's commit hook doesn't check commits.`,
			"git config core.hooksPath .githooks",
		);
	}
	return warn("hooks", "The commit hook isn't set up in this clone, so commits aren't checked.", "mise run install");
}

export function rbxMergeCheck(host: DoctorHost): Check | undefined {
	if (toolsOnly(host)) return undefined;
	if (!(host.readFile(path.join(host.root, "mise.toml")) ?? "").includes("rbx-merge")) return undefined;
	if (git(host, "rev-parse", "--git-dir").status !== 0) return undefined;
	const driver = git(host, "config", "--get", "merge.rbxdom.driver").stdout.trim();
	const configured = driver.split(" merge ")[0] ?? "";
	const tool = host.run("mise", ["which", "rbx-merge"], host.root).stdout.trim().replaceAll("\\", "/");
	if (driver === "" || !host.exists(configured)) {
		return warn("rbx-merge", "git isn't set up to diff and merge the world's .rbxm files as text.", "mise run install");
	}
	if (tool !== "" && tool !== configured) {
		return warn(
			"rbx-merge",
			"git's .rbxm merge driver points at a version of rbx-merge that is no longer the pinned one.",
			"mise run install",
		);
	}
	return ok("rbx-merge", "git merges the world's .rbxm files as text");
}

function taskOf(key: string): string | undefined {
	if (/^ROBLOX_(OPEN_CLOUD_API_KEY|UNIVERSE_ID|PLACE_ID)$/.test(key)) return "test:engine";
	if (key.startsWith("ROBLOX_PUBLISH_")) return "publish";
	if (key.startsWith("ROBLOX_ERRORS_")) return "errors";
	if (key === "ROBLOX_ASSET_DELIVERY_API_KEY") return "play";
	return undefined;
}

/** Only which keys are set is read from `.env`, never what they are set to. */
export function envCheck(host: DoctorHost): Check[] {
	const example = host.readFile(path.join(host.root, ".env.example"));
	if (example === undefined) return [];
	const wanted = new Map<string, string[]>();
	for (const key of Object.keys(util.parseEnv(example))) {
		const task = taskOf(key);
		if (task !== undefined) wanted.set(task, [...(wanted.get(task) ?? []), key]);
	}
	const file = [host.root, host.mainRoot]
		.flatMap((dir) => (dir === undefined ? [] : [path.join(dir, ".env")]))
		.map((candidate) => host.readFile(candidate))
		.find((text) => text !== undefined);
	const set = new Set(
		Object.entries(file === undefined ? {} : util.parseEnv(file))
			.filter(([, value]) => value !== undefined && value !== "")
			.map(([key]) => key),
	);
	const checks: Check[] = [];
	for (const [task, keys] of wanted) {
		const missing = keys.filter((key) => !set.has(key) && (host.env[key] ?? "") === "");
		if (missing.length > 0 && missing.length < keys.length) {
			checks.push(
				warn(
					`env-${task}`,
					`mise run ${task} needs ${missing.join(", ")}, which .env doesn't set.`,
					`Add ${missing.length === 1 ? "it" : "them"} to .env (see .env.example)`,
				),
			);
		}
	}
	if (checks.length > 0) return checks;
	const used = [...wanted]
		.filter(([, keys]) => keys.some((key) => set.has(key)))
		.map(([task]) => task)
		.sort();
	return [
		ok(
			"env",
			used.length === 0
				? "No keys in .env; mise run check needs none"
				: `.env sets the keys for ${used.map((task) => `mise run ${task}`).join(", ")}`,
		),
	];
}

interface Studio {
	/** Where this machine's Studio keeps plugins, when it is installed. */
	plugins: string | undefined;
	installed: boolean;
	where?: string;
}

/** Roblox Studio on this machine: Windows', macOS', or from WSL the Windows one under /mnt/c. */
export function findStudio(host: DoctorHost): Studio {
	const exe = "RobloxStudioBeta.exe";
	const roblox = (local: string, join: (...parts: string[]) => string) => {
		const versions = join(local, "Roblox", "Versions");
		return {
			plugins: join(local, "Roblox", "Plugins"),
			installed: host.readDir(versions).some((version) => host.exists(join(versions, version, exe))),
		};
	};
	if (host.platform === "win32") {
		const local = host.env.LOCALAPPDATA ?? path.win32.join(host.home, "AppData", "Local");
		return { ...roblox(local, path.win32.join), where: path.win32.join(local, "Roblox") };
	}
	if (host.platform === "darwin") {
		const app = "/Applications/RobloxStudio.app";
		return {
			installed: host.exists(app),
			plugins: path.posix.join(host.home, "Documents", "Roblox", "Plugins"),
			where: app,
		};
	}
	const local = host.platform === "linux" && host.isWsl() ? wslLocalAppData(host) : undefined;
	if (local !== undefined) return { ...roblox(local, path.posix.join), where: path.posix.join(local, "Roblox") };
	return { installed: false, plugins: undefined };
}

function pluginCheck(host: DoctorHost, plugins: string): Check {
	const install = host.isWsl() ? `Install it in Windows' Studio: ${ROJO_DOCS}` : "mise x -- rojo plugin install";
	const installed = host.readDir(plugins);
	const found = PLUGIN_FILES.find((file) => installed.includes(file));
	if (found === undefined) {
		return warn(
			"rojo-plugin",
			`Rojo's Studio plugin isn't in ${plugins}. A copy installed from the Creator Store isn't seen here.`,
			install,
		);
	}
	const model = host.run("rbx-merge", ["textconv", path.join(plugins, found)], host.root);
	const theirs = /StringValue "Version"\s+Value = "([\w.-]+)/.exec(model.stdout)?.[1];
	const ours = /^Rojo (\S+)/m.exec(host.run("rojo", ["--version"], host.root).stdout)?.[1];
	if (theirs === undefined || ours === undefined || theirs === ours) {
		return ok("rojo-plugin", `Rojo's Studio plugin is installed (${found})`);
	}
	return warn(
		"rojo-plugin",
		`Rojo's Studio plugin is version ${theirs} and this game's Rojo is ${ours}, so Studio may not connect to it. Every project uses that plugin.`,
		`${install}${host.isWsl() ? "" : ","} then restart Studio`,
	);
}

export function studioChecks(host: DoctorHost): Check[] {
	const studio = findStudio(host);
	if (host.platform === "linux" && !host.isWsl()) {
		return [ok("studio", "Roblox Studio doesn't run on Linux; the check, tests and UI pictures don't need it")];
	}
	if (!studio.installed || studio.plugins === undefined) {
		return [
			warn(
				"studio",
				"Roblox Studio isn't installed (only mise run dev and the Studio tasks need it).",
				host.isWsl()
					? "Install Roblox Studio on Windows: https://create.roblox.com/landing"
					: "Install Roblox Studio: https://create.roblox.com/landing",
			),
		];
	}
	return [ok("studio", `Roblox Studio is installed (${studio.where})`), pluginCheck(host, studio.plugins)];
}

type Tool = "claude" | "codex" | "cursor" | "gemini";

function registered(host: DoctorHost, tool: Tool): boolean | undefined {
	const { env } = host;
	const available = (command: string) => host.run(command, ["--version"]).status === 0;
	const inJson = (folder: string, name: string) => {
		if (!host.exists(path.join(host.home, folder))) return undefined;
		try {
			const settings = JSON.parse(host.readFile(path.join(host.home, folder, name)) ?? "{}") as {
				mcpServers?: Record<string, unknown>;
			};
			return settings.mcpServers !== undefined && SERVER in settings.mcpServers;
		} catch {
			return false;
		}
	};
	if (tool === "claude") {
		if (env.BASEPLATE_NO_CLAUDE_PLUGIN === "1" || !available("claude")) return undefined;
		const cwd = host.mainRoot ?? host.root;
		return (
			host.run("claude", ["mcp", "get", SERVER], cwd).status === 0 ||
			/roblox-studio/i.test(host.run("claude", ["plugin", "list"], cwd).stdout)
		);
	}
	if (tool === "codex") {
		const home = env.CODEX_HOME ?? path.join(host.home, ".codex");
		if (available("codex")) return host.run("codex", ["mcp", "get", SERVER]).status === 0;
		if (!host.exists(home)) return undefined;
		return new RegExp(`^\\s*\\[mcp_servers\\.("?)${SERVER}\\1(\\.[^\\]]*)?\\]`, "m").test(
			host.readFile(path.join(home, "config.toml")) ?? "",
		);
	}
	return tool === "cursor" ? inJson(".cursor", "mcp.json") : inJson(".gemini", "settings.json");
}

const LABELS: Record<Tool, string> = {
	claude: "Claude Code",
	codex: "Codex CLI",
	cursor: "Cursor",
	gemini: "Gemini CLI",
};

export function studioMcpCheck(host: DoctorHost): Check | undefined {
	const { env } = host;
	if (env.BASEPLATE_NO_STUDIO_MCP === "1" || (env.CI !== undefined && env.CI !== "" && env.CI !== "false"))
		return undefined;
	if (studioLauncher(host) === undefined) return undefined;
	const agents = (readRecord(host.root) as { agents?: string[] } | undefined)?.agents;
	const tools = (Object.keys(LABELS) as Tool[]).filter((tool) => agents === undefined || agents.includes(tool));
	const states = tools
		.map((tool) => [tool, registered(host, tool)] as const)
		.filter(([, state]) => state !== undefined);
	if (states.length === 0) return undefined;
	const missing = states.filter(([, state]) => state === false).map(([tool]) => LABELS[tool]);
	if (missing.length === 0)
		return ok(
			"studio-mcp",
			`Studio's MCP server is registered with ${states.map(([tool]) => LABELS[tool]).join(", ")}`,
		);
	return warn("studio-mcp", `Studio's MCP server isn't registered with ${missing.join(", ")}.`, "mise run install");
}

export function runChecks(host: DoctorHost): Check[] {
	const mise = miseCheck(host);
	const withMise = mise.status === "ok" ? [trustCheck(host), toolsCheck(host)] : [];
	return [
		platformCheck(host),
		...gitCheck(host),
		gitBashCheck(host),
		mise,
		...withMise,
		packagesCheck(host),
		generatedCheck(host),
		checkOffCheck(host),
		checkKnownCheck(host),
		kitToolsCheck(host),
		hooksCheck(host),
		...(mise.status === "ok" ? [rbxMergeCheck(host)] : []),
		...envCheck(host),
		...studioChecks(host),
		studioMcpCheck(host),
	].filter((check): check is Check => check !== undefined);
}

const MARKS: Record<Status, string> = { ok: "✓", warn: "!", fail: "✗" };

export function summary(checks: Check[]): string {
	const count = (status: Status) => checks.filter((check) => check.status === status).length;
	const [failed, warned] = [count("fail"), count("warn")];
	if (failed === 0 && warned === 0) return `Everything is ready (${checks.length} checks).`;
	const parts = [
		failed > 0 ? `${failed} failed` : undefined,
		warned > 0 ? `${warned} ${warned === 1 ? "warning" : "warnings"}` : undefined,
	];
	return `${parts.filter((part) => part !== undefined).join(", ")}, ${count("ok")} ok.`;
}

export function render(checks: Check[]): string {
	const lines = checks.flatMap((check) => [
		`${MARKS[check.status]} ${check.message}`,
		...(check.fix === undefined || check.status === "ok" ? [] : [`    fix: ${check.fix}`]),
	]);
	return [...lines, "", summary(checks)].join("\n");
}

if (import.meta.main) {
	const root = gameRoot();
	const update = await updateCheck(root);
	const checks = [...runChecks(realDoctorHost(root)), ...(update === undefined ? [] : [update])];
	const failed = checks.some((check) => check.status === "fail");
	if (process.argv.includes("--json")) console.log(JSON.stringify({ ok: !failed, checks }));
	else console.log(render(checks));
	process.exit(failed ? 1 : 0);
}
