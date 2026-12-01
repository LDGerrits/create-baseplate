import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { type Host, registerStudioMcp, studioLauncher } from "./studio-mcp.ts";

const WSL_ARGS = ["/c", "cd /d %LOCALAPPDATA% && %LOCALAPPDATA%\\Roblox\\mcp.bat"];

interface Fake {
	host: Host;
	calls: string[][];
	lines: string[];
}

// A machine with the given tools: `tools` maps a command to its canned replies by subcommand.
function fake(home: string, options: Partial<Host> & { tools?: string[]; known?: string[] } = {}): Fake {
	const calls: string[][] = [];
	const lines: string[] = [];
	const { tools = [], known = [], ...rest } = options;
	// Windows' C: drive as WSL sees it, with one user's Local AppData folder in the temp folder.
	const onC = (file: string) => file.replace(/^\/mnt\/c\/Users\/me\/AppData\/Local/, path.join(home, "win"));
	const host: Host = {
		platform: "linux",
		env: {},
		home,
		exists: (file) => fs.existsSync(onC(file)),
		readDir: (dir) =>
			dir === "/mnt/c/Users" ? ["Public", "me"] : fs.existsSync(onC(dir)) ? fs.readdirSync(onC(dir)) : [],
		readFile: (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined),
		isWsl: () => true,
		run: (command, args, cwd) => {
			calls.push([command, ...args, ...(cwd === undefined ? [] : [`@${cwd}`])]);
			if (args[0] === "--version") return { status: tools.includes(command) ? 0 : 1, stdout: "" };
			if (args[1] === "get") return { status: known.includes(command) ? 0 : 1, stdout: "" };
			if (args[0] === "plugin") return { status: 0, stdout: "" };
			return { status: 0, stdout: "" };
		},
		log: (line) => lines.push(line),
		...rest,
	};
	return { host, calls, lines };
}

function withHome(body: (home: string) => void) {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-"));
	try {
		body(home);
	} finally {
		fs.rmSync(home, { recursive: true, force: true });
	}
}

const installStudio = (home: string) => {
	fs.mkdirSync(path.join(home, "win/Roblox/Versions/version-1"), { recursive: true });
	fs.writeFileSync(path.join(home, "win/Roblox/Versions/version-1/RobloxStudioBeta.exe"), "");
	fs.writeFileSync(path.join(home, "win/Roblox/mcp.bat"), "");
};

test("the launcher is Windows', macOS's, or Windows' through WSL, and only where Studio is installed", () => {
	withHome((home) => {
		const windows = fake(home, {
			platform: "win32",
			env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" },
			exists: (file) => file === "C:\\Users\\me\\AppData\\Local\\Roblox\\mcp.bat",
		}).host;
		assert.deepEqual(studioLauncher(windows), {
			command: "cmd",
			args: ["/c", "C:\\Users\\me\\AppData\\Local\\Roblox\\mcp.bat"],
		});
		assert.equal(studioLauncher({ ...windows, exists: () => false }), undefined);

		const mac = fake(home, { platform: "darwin", exists: (file) => file.endsWith("/StudioMCP") }).host;
		assert.deepEqual(studioLauncher(mac), {
			command: "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP",
			args: [],
		});
		assert.equal(studioLauncher({ ...mac, exists: () => false }), undefined);

		assert.equal(studioLauncher(fake(home).host), undefined, "Studio isn't installed");
		installStudio(home);
		assert.deepEqual(studioLauncher(fake(home).host), { command: "cmd.exe", args: WSL_ARGS });
		assert.equal(studioLauncher(fake(home, { isWsl: () => false }).host), undefined, "Linux without WSL");
	});
});

test("nothing happens in CI, when opted out, or without Studio", () => {
	withHome((home) => {
		installStudio(home);
		fs.mkdirSync(path.join(home, ".cursor"));
		for (const env of [{ CI: "true" }, { BASEPLATE_NO_STUDIO_MCP: "1" }]) {
			const { host, lines } = fake(home, { env, tools: ["claude"] });
			registerStudioMcp(home, host);
			assert.deepEqual(lines, []);
			assert.equal(fs.existsSync(path.join(home, ".cursor/mcp.json")), false);
		}
		const none = fake(home, { isWsl: () => false, tools: ["claude"] });
		registerStudioMcp(home, none.host);
		assert.deepEqual([none.lines, none.calls], [[], []]);
	});
});

test("Cursor and Gemini CLI get a user-level entry beside what they already have, and keep an existing one", () => {
	withHome((home) => {
		installStudio(home);
		fs.mkdirSync(path.join(home, ".cursor"));
		fs.mkdirSync(path.join(home, ".gemini"));
		fs.writeFileSync(
			path.join(home, ".gemini/settings.json"),
			JSON.stringify({ theme: "dark", mcpServers: { other: { command: "x" } } }),
		);
		const { host, lines } = fake(home);
		registerStudioMcp(home, host);
		assert.deepEqual(lines, [
			"Registered Roblox Studio's MCP server with Cursor.",
			"Registered Roblox Studio's MCP server with Gemini CLI.",
		]);
		const cursor = JSON.parse(fs.readFileSync(path.join(home, ".cursor/mcp.json"), "utf8"));
		assert.deepEqual(cursor, { mcpServers: { Roblox_Studio: { command: "cmd.exe", args: WSL_ARGS } } });
		const gemini = JSON.parse(fs.readFileSync(path.join(home, ".gemini/settings.json"), "utf8"));
		assert.deepEqual(gemini, {
			theme: "dark",
			mcpServers: { other: { command: "x" }, Roblox_Studio: { command: "cmd.exe", args: WSL_ARGS } },
		});

		fs.writeFileSync(
			path.join(home, ".cursor/mcp.json"),
			JSON.stringify({ mcpServers: { Roblox_Studio: { url: "u" } } }),
		);
		const again = fake(home);
		registerStudioMcp(home, again.host);
		assert.deepEqual(again.lines, []);
		assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, ".cursor/mcp.json"), "utf8")), {
			mcpServers: { Roblox_Studio: { url: "u" } },
		});
	});
});

test("a settings file that isn't JSON is left alone", () => {
	withHome((home) => {
		installStudio(home);
		fs.mkdirSync(path.join(home, ".cursor"));
		fs.writeFileSync(path.join(home, ".cursor/mcp.json"), "{ not json");
		const originalWarn = console.warn;
		console.warn = () => {};
		try {
			registerStudioMcp(home, fake(home).host);
		} finally {
			console.warn = originalWarn;
		}
		assert.equal(fs.readFileSync(path.join(home, ".cursor/mcp.json"), "utf8"), "{ not json");
	});
});

test("Codex's config.toml gets a table appended once, without touching the rest", () => {
	withHome((home) => {
		installStudio(home);
		fs.mkdirSync(path.join(home, ".codex"));
		const file = path.join(home, ".codex/config.toml");
		fs.writeFileSync(file, 'model = "x"\n\n[mcp_servers.other]\ncommand = "y"\n');
		const first = fake(home);
		registerStudioMcp(home, first.host);
		assert.deepEqual(first.lines, ["Registered Roblox Studio's MCP server with Codex CLI."]);
		const text = fs.readFileSync(file, "utf8");
		assert.equal(
			text,
			`model = "x"\n\n[mcp_servers.other]\ncommand = "y"\n\n[mcp_servers.Roblox_Studio]\ncommand = "cmd.exe"\nargs = [${WSL_ARGS.map((arg) => JSON.stringify(arg)).join(", ")}]\n`,
		);
		const second = fake(home);
		registerStudioMcp(home, second.host);
		assert.deepEqual(second.lines, []);
		assert.equal(fs.readFileSync(file, "utf8"), text);
	});
});

test("Claude Code and Codex are registered through their CLIs, in the main checkout, unless already known", () => {
	withHome((home) => {
		installStudio(home);
		const root = path.join(home, "game");
		const add = ["mcp", "add"];
		const first = fake(home, { tools: ["claude", "codex"] });
		registerStudioMcp(root, first.host);
		assert.deepEqual(first.lines, [
			"Registered Roblox Studio's MCP server with Claude Code.",
			"Registered Roblox Studio's MCP server with Codex CLI.",
		]);
		assert.deepEqual(
			first.calls.find((call) => call[0] === "claude" && call[1] === "mcp" && call[2] === "add"),
			["claude", ...add, "--scope", "local", "Roblox_Studio", "--", "cmd.exe", ...WSL_ARGS, `@${root}`],
		);
		assert.deepEqual(
			first.calls.find((call) => call[0] === "codex" && call[2] === "add"),
			["codex", ...add, "Roblox_Studio", "--", "cmd.exe", ...WSL_ARGS],
		);

		const known = fake(home, { tools: ["claude", "codex"], known: ["claude", "codex"] });
		registerStudioMcp(root, known.host);
		assert.deepEqual(known.lines, []);

		const optedOut = fake(home, { env: { BASEPLATE_NO_CLAUDE_PLUGIN: "1" }, tools: ["claude"] });
		registerStudioMcp(root, optedOut.host);
		assert.deepEqual(optedOut.lines, []);
		assert.equal(
			optedOut.calls.some((call) => call[0] === "claude"),
			false,
		);
	});
});
