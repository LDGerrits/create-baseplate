// Stops what an agent must leave to a person in this project: publishing, Studio's tools that reach
// the live game, code written inside Studio (the code is in files, which Rojo syncs), and reading
// the keys in .env, and, in a roblox-ts project, edits to what rbxtsc writes. Every agent tool runs it before a tool call: .agents/hooks/run guard.ts <format>.
import fs from "node:fs";
import path from "node:path";
import { type Format, formatArg, projectRoot } from "./project.ts";

export interface Payload {
	tool_name?: string; // Claude Code, Codex, Cursor and Gemini CLI
	tool_input?: Record<string, unknown>;
	toolName?: string; // Copilot
	toolArgs?: unknown; // Copilot: the arguments, as an object or a JSON string
	command?: string; // Cursor's beforeShellExecution
	file_path?: string; // Cursor's beforeReadFile
	hook_event_name?: string;
	cwd?: string;
	workspace_roots?: string[]; // Cursor
}

/** Where the call happens: the project's folder, the session's, and whether rbxtsc compiles the code. */
export interface Where {
	root: string;
	start: string;
	compiled: boolean;
}

// rbxtsc compiles src/ into out/ and copies its runtime into include/; an edit there is overwritten.
const COMPILED = /^(out|include)\//;
const READS = /read|grep|glob|search|list|^ls$|view|fetch/i;

function compiledReason(files: string[], where: Where): string | undefined {
	if (!where.compiled) return undefined;
	const hit = files
		.map((file) => path.relative(where.root, path.resolve(where.start, file)).split(path.sep).join("/"))
		.find((file) => COMPILED.test(file));
	return hit === undefined
		? undefined
		: `${hit} is rbxtsc's output, so an edit to it is overwritten on the next compile: edit the TypeScript in src/ and run \`mise run check\`.`;
}

/** Whether the project in `root` is roblox-ts's, by its package.json. */
export function isCompiled(root: string): boolean {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as Record<string, unknown>;
		return ["dependencies", "devDependencies"].some(
			(field) => typeof pkg[field] === "object" && pkg[field] !== null && "roblox-ts" in (pkg[field] as object),
		);
	} catch {
		return false;
	}
}

export function toolInput(payload: Payload): Record<string, unknown> {
	let input = payload.tool_input ?? payload.toolArgs;
	if (typeof input === "string") {
		try {
			input = JSON.parse(input);
		} catch {
			input = { command: input };
		}
	}
	return typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
}

const PATH_KEYS = new Set(["file_path", "path", "paths", "include", "notebook_path", "target_file", "filePath"]);
const isSecretFile = (file: string) => /(^|[/\\])\.env(\.(?!example$)[\w.*-]+|\*+)?$/.test(file);
const SECRET =
	".env holds secret keys: don't print it. .env.example, if there is one, lists the names it can hold; ask the user which are set.";
const SECRET_IN_COMMAND = /(^|[\s/'"<=`(])\.env(\.(?!example\b)[\w.-]+)?(?=$|[\s'"`\\;|&)])/;
const SAFE_WITH_SECRET = /^\s*(ls|test|\[|stat|touch|git\s+(check-ignore|status|ls-files))(?=\s)/;

// Roblox Studio's MCP server. Each agent tool names its tools its own way
// (mcp__Roblox_Studio__execute_luau, Roblox_Studio-execute_luau, execute_luau): the tool is the end.
const STUDIO_TOOL = /(?:^|[_\-:/.])(open_cloud_invoke|execute_luau|multi_edit|create_skill|edit_skill)$/;
const LIVE_LUAU =
	/DataStoreService|MemoryStoreService|MessagingService|GetSecret|RequestAsync|PostAsync|HttpService\W[\s\S]*GetAsync/;
// Read from the call's arguments as JSON, where a quote is escaped: `Instance.new(\"Script\")`.
const WRITES_CODE =
	/\.Source\s*=(?!=)|Instance\.new\(\s*\\?["'](Script|LocalScript|ModuleScript)\\?["']|UpdateSourceAsync/;
const CODE_IN_FILES =
	"The code is in files, which Rojo syncs into Studio: edit them on disk (the project file says which folder lands where), not in Studio, where the next sync overwrites it and the check never sees it.";

function checkStudioTool(tool: string, name: string, input: Record<string, unknown>): string | undefined {
	if (tool === "create_skill" || tool === "edit_skill") {
		return "Studio's skills belong to the user's Roblox account and load in every place they open, so only the user changes them. Put guidance for this project in AGENTS.md, or tell the user what you would change.";
	}
	if (tool === "open_cloud_invoke") {
		return "Open Cloud acts on the live game: publishing, restarting servers, products, player data. Only a person does that: tell the user what you would run and why.";
	}
	// Other MCP servers have tools of this common name; only Studio's edits scripts in the place.
	if (tool === "multi_edit") return /roblox/i.test(name) ? CODE_IN_FILES : undefined;
	const code = JSON.stringify(input);
	if (WRITES_CODE.test(code)) return CODE_IN_FILES;
	if (LIVE_LUAU.test(code)) {
		return "Run in Studio, this Luau reaches the published game's real player data or the internet. Ask the user to run it, or test the code another way.";
	}
	return undefined;
}

// Codex reports file edits as an apply_patch command; its file names follow these markers.
const patched = (patch: string) =>
	[...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)].map((m) =>
		(m[1] ?? m[2] ?? "").trim(),
	);

function checkCommand(full: string): string | undefined {
	// A commit's message says what it likes: only the command itself counts.
	const command = full.replace(/(\s(?:-[A-Za-z]*m\s*|--message(?:=|\s+)))("(?:[^"\\]|\\.)*"|'[^']*')/g, '$1""');
	if (/\brojo\s+upload\b/.test(command) || /\bmise\b[^|;&\n]*\s(run\s+)?publish\b/.test(command)) {
		return "Publishing replaces the game players join. Only a person publishes: tell the user it's ready.";
	}
	if (/\b(rokit|aftman|foreman)\s+(add|install|init|update)\b/.test(command)) {
		return "This project's tools are mise's: pin a tool in mise.toml, then `mise lock` and `mise install`. The check fails while a tool manager's file still pins it at another version: change it there too.";
	}
	const parts = command.split(/;|&&|\|\||\n/);
	if (parts.some((part) => SECRET_IN_COMMAND.test(part) && !SAFE_WITH_SECRET.test(part))) return SECRET;
	return undefined;
}

export function guardReason(
	payload: Payload,
	where: Where = { root: ".", start: ".", compiled: false },
): string | undefined {
	const toolName = payload.tool_name ?? payload.toolName;
	const input = toolInput(payload);
	const studioTool = toolName === undefined ? undefined : STUDIO_TOOL.exec(toolName)?.[1];
	if (studioTool !== undefined) return checkStudioTool(studioTool, toolName ?? "", input);
	if (payload.hook_event_name === "beforeMCPExecution") return undefined;
	const files = [
		payload.file_path,
		...Object.entries(input)
			.filter(([key]) => PATH_KEYS.has(key))
			.flatMap(([, value]) => (Array.isArray(value) ? value : [value])),
	].filter((file): file is string => typeof file === "string" && file !== "");
	if (files.some(isSecretFile)) return SECRET;
	const reads = payload.hook_event_name === "beforeReadFile" || (toolName !== undefined && READS.test(toolName));
	if (!reads) {
		const compiled = compiledReason(files, where);
		if (compiled !== undefined) return compiled;
	}
	const command = payload.command ?? (typeof input.command === "string" ? input.command : undefined);
	// A patch's text is the file's, not a command to run; only its file names count.
	if (toolName === "apply_patch") {
		const names = command === undefined ? [] : patched(command);
		return names.some(isSecretFile) ? SECRET : compiledReason(names, where);
	}
	return command === undefined ? undefined : checkCommand(command);
}

export function guardOutput(format: Format, reason: string | undefined): object | undefined {
	switch (format) {
		case "cursor":
			return reason === undefined
				? { permission: "allow" }
				: { permission: "deny", agent_message: reason, user_message: reason };
		case "copilot":
			return reason === undefined ? undefined : { permissionDecision: "deny", permissionDecisionReason: reason };
		case "gemini":
			return reason === undefined ? undefined : { decision: "deny", reason };
		default:
			return reason === undefined
				? undefined
				: {
						hookSpecificOutput: {
							hookEventName: "PreToolUse",
							permissionDecision: "deny",
							permissionDecisionReason: reason,
						},
					};
	}
}

if (import.meta.main) {
	let payload: Payload = {};
	try {
		payload = JSON.parse(fs.readFileSync(0, "utf8")) as Payload;
	} catch {}
	const start = payload.cwd ?? payload.workspace_roots?.[0] ?? process.cwd();
	const root = projectRoot(start) ?? start;
	const output = guardOutput(
		formatArg(process.argv[2]),
		guardReason(payload, { root, start, compiled: isCompiled(root) }),
	);
	if (output !== undefined) console.log(JSON.stringify(output));
}
