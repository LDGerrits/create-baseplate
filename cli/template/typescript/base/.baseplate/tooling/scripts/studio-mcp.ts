import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Roblox Studio ships a stdio launcher for its MCP server. Each agent tool gets it registered at
// user level (or in Claude Code's local scope), never in a file of the game: the command differs
// per OS, and a committed one would show as failed whenever Studio is closed.
export const SERVER = "Roblox_Studio";

export interface Launcher {
	command: string;
	args: string[];
}

export interface Host {
	platform: NodeJS.Platform;
	env: NodeJS.ProcessEnv;
	home: string;
	exists: (file: string) => boolean;
	readFile: (file: string) => string | undefined;
	isWsl: () => boolean;
	run: (command: string, args: string[], cwd?: string) => { status: number | null; stdout: string };
	log: (line: string) => void;
}

export const realHost: Host = {
	platform: process.platform,
	env: process.env,
	home: os.homedir(),
	exists: (file) => fs.existsSync(file),
	readFile: (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined),
	isWsl: () => {
		try {
			return /microsoft/i.test(fs.readFileSync("/proc/version", "utf8"));
		} catch {
			return false;
		}
	},
	run: (command, args, cwd) => {
		const windows = process.platform === "win32";
		const quoted = windows ? args.map((arg) => (/[\s"]/.test(arg) ? `"${arg.replaceAll('"', '\\"')}"` : arg)) : args;
		const result = spawnSync(command, quoted, { cwd, encoding: "utf8", shell: windows });
		return { status: result.status, stdout: `${result.stdout ?? ""}${result.stderr ?? ""}` };
	},
	log: (line) => console.log(line),
};

const MAC_LAUNCHER = "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP";

// The launcher of the Studio installed on this machine, or undefined when there is none.
export function studioLauncher(host: Host): Launcher | undefined {
	if (host.platform === "darwin") return host.exists(MAC_LAUNCHER) ? { command: MAC_LAUNCHER, args: [] } : undefined;
	if (host.platform === "win32") {
		const base = host.env.LOCALAPPDATA;
		if (base === undefined || base === "") return undefined;
		const launcher = path.win32.join(base, "Roblox", "mcp.bat");
		return host.exists(launcher) ? { command: "cmd", args: ["/c", launcher] } : undefined;
	}
	if (host.platform !== "linux" || !host.isWsl()) return undefined;
	// From WSL, Windows' launcher runs through cmd.exe; `cd /d` keeps cmd from warning that UNC paths
	// (the WSL working directory) aren't supported.
	const echoed = host.run("cmd.exe", ["/c", "echo %LOCALAPPDATA%"], "/mnt/c");
	const windows =
		echoed.status === 0
			? echoed.stdout
					.split(/\r?\n/)
					.filter((line) => line.trim() !== "")
					.at(-1)
					?.trim()
			: undefined;
	if (windows === undefined || windows.includes("%")) return undefined;
	const converted = host.run("wslpath", ["-u", windows]);
	const local = converted.status === 0 ? converted.stdout.trim() : "";
	if (local === "" || !host.exists(path.posix.join(local, "Roblox", "mcp.bat"))) return undefined;
	return { command: "cmd.exe", args: ["/c", "cd /d %LOCALAPPDATA% && %LOCALAPPDATA%\\Roblox\\mcp.bat"] };
}

export type Merge = "added" | "present" | "unreadable";

// Adds mcpServers.Roblox_Studio to a JSON settings file, keeping everything else in it.
export function addToJson(host: Host, file: string, launcher: Launcher): Merge {
	const text = host.readFile(file);
	let settings: Record<string, unknown> = {};
	if (text !== undefined && text.trim() !== "") {
		try {
			const parsed: unknown = JSON.parse(text);
			if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return "unreadable";
			settings = parsed as Record<string, unknown>;
		} catch {
			return "unreadable";
		}
	}
	const servers = settings.mcpServers ?? {};
	if (typeof servers !== "object" || servers === null || Array.isArray(servers)) return "unreadable";
	if (SERVER in servers) return "present";
	settings.mcpServers = { ...servers, [SERVER]: { command: launcher.command, args: launcher.args } };
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, `${JSON.stringify(settings, undefined, 2)}\n`);
	return "added";
}

// Appends [mcp_servers.Roblox_Studio] to Codex's config.toml unless the table is already there.
export function addToToml(host: Host, file: string, launcher: Launcher): Merge {
	const text = host.readFile(file) ?? "";
	if (new RegExp(`^\\s*\\[mcp_servers\\.("?)${SERVER}\\1(\\.[^\\]]*)?\\]`, "m").test(text)) return "present";
	const block = `[mcp_servers.${SERVER}]\ncommand = ${JSON.stringify(launcher.command)}\nargs = [${launcher.args.map((arg) => JSON.stringify(arg)).join(", ")}]\n`;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, `${text === "" ? "" : `${text.replace(/\s*$/, "")}\n\n`}${block}`);
	return "added";
}

// Registers Studio's MCP server with each agent tool on this machine, with one line for each
// registration and nothing when there is nothing to do. `root` is the game's main checkout, where
// Claude Code keeps the project's local settings.
export function registerStudioMcp(root: string, host: Host = realHost): void {
	const { env } = host;
	if (env.BASEPLATE_NO_STUDIO_MCP === "1" || (env.CI !== undefined && env.CI !== "" && env.CI !== "false")) return;
	const launcher = studioLauncher(host);
	if (launcher === undefined) return;
	const tell = (tool: string) => host.log(`Registered Roblox Studio's MCP server with ${tool}.`);
	const warn = (tool: string, why: string) =>
		console.warn(`Couldn't register Roblox Studio's MCP server with ${tool}: ${why}`);
	const available = (command: string) => host.run(command, ["--version"]).status === 0;

	if (env.BASEPLATE_NO_CLAUDE_PLUGIN !== "1" && available("claude")) {
		// Local scope is keyed by the main checkout's path, which worktrees share, as with the plugin.
		const known =
			host.run("claude", ["mcp", "get", SERVER], root).status === 0 ||
			/roblox-studio/i.test(host.run("claude", ["plugin", "list"], root).stdout);
		if (!known) {
			const added = host.run(
				"claude",
				["mcp", "add", "--scope", "local", SERVER, "--", launcher.command, ...launcher.args],
				root,
			);
			if (added.status === 0) tell("Claude Code");
			else warn("Claude Code", added.stdout.trim());
		}
	}

	const codexHome = env.CODEX_HOME ?? path.join(host.home, ".codex");
	if (available("codex")) {
		if (host.run("codex", ["mcp", "get", SERVER]).status !== 0) {
			const added = host.run("codex", ["mcp", "add", SERVER, "--", launcher.command, ...launcher.args]);
			if (added.status === 0) tell("Codex CLI");
			else warn("Codex CLI", added.stdout.trim());
		}
	} else if (host.exists(codexHome)) {
		if (addToToml(host, path.join(codexHome, "config.toml"), launcher) === "added") tell("Codex CLI");
	}

	for (const [tool, folder, name] of [
		["Cursor", ".cursor", "mcp.json"],
		["Gemini CLI", ".gemini", "settings.json"],
	] as const) {
		if (!host.exists(path.join(host.home, folder))) continue;
		const file = path.join(host.home, folder, name);
		const result = addToJson(host, file, launcher);
		if (result === "added") tell(tool);
		else if (result === "unreadable") warn(tool, `${file} isn't a JSON object with room for mcpServers.`);
	}
}
