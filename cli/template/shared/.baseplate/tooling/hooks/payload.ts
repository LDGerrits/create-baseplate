// What an agent tool hands a hook on stdin: each tool names the same things its own way.
import fs from "node:fs";

export interface Payload {
	cwd?: string;
	session_id?: string; // Claude Code, Codex and Gemini CLI
	sessionId?: string; // Copilot
	transcript_path?: string; // Claude Code, Codex and Gemini CLI: the session so far, as JSON lines
	hook_event_name?: string;
	tool_name?: string; // Claude Code, Codex, Cursor and Gemini CLI
	tool_input?: Record<string, unknown>;
	toolName?: string; // Copilot
	toolArgs?: unknown; // Copilot: the arguments, as an object or a JSON string
	command?: string; // Cursor's beforeShellExecution
	file_path?: string; // Cursor's beforeReadFile
	workspace_roots?: string[]; // Cursor
	stop_hook_active?: boolean; // Claude Code, Codex, Copilot and Gemini CLI: this stop already continued once
	status?: string; // Cursor: "completed", "aborted" (the user pressed Stop) or "error"
	loop_count?: number; // Cursor: follow-ups so far
}

export function readPayload(): Payload {
	try {
		return JSON.parse(fs.readFileSync(0, "utf8")) as Payload;
	} catch {
		return {};
	}
}

/** The folder the session is in. */
export const startOf = (payload: Payload) => payload.cwd ?? payload.workspace_roots?.[0] ?? process.cwd();

export const sessionOf = (payload: Payload) => payload.session_id ?? payload.sessionId;

export const toolOf = (payload: Payload) => payload.tool_name ?? payload.toolName;

// Each agent tool's shell tool: Claude Code's Bash and PowerShell (Windows), Codex's Bash, Gemini
// CLI's run_shell_command, Copilot's bash and powershell, Cursor's Shell and its afterShellExecution hook.
export const SHELL_TOOLS = /^(Bash|bash|PowerShell|powershell|run_shell_command|Shell|shell)$/;

export const isShell = (payload: Payload) =>
	SHELL_TOOLS.test(toolOf(payload) ?? "") ||
	// Cursor's own hook for shell commands names no tool.
	/ShellExecution$/.test(payload.hook_event_name ?? "");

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

const commandIn = (payload: Payload) => {
	const { command } = toolInput(payload);
	return payload.command ?? (typeof command === "string" ? command : undefined);
};

/** Codex reports its edits as one apply_patch call, the patch in `command`. */
export const patchOf = (payload: Payload) => (toolOf(payload) === "apply_patch" ? commandIn(payload) : undefined);

export const commandOf = (payload: Payload) => (toolOf(payload) === "apply_patch" ? undefined : commandIn(payload));

const patched = (patch: string) =>
	[...patch.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)].map(([, file = ""]) => file.trim());

// The argument that names the file, across the tools' edit and read tools: file_path (Claude Code,
// Gemini CLI), path (Copilot), notebook_path (Claude Code), target_file (Cursor's own tools).
const PATH_KEYS = new Set(["file_path", "path", "paths", "include", "notebook_path", "target_file", "filePath"]);

/** The files a call names, as it names them. */
export function namedFiles(payload: Payload): string[] {
	const patch = patchOf(payload);
	if (patch !== undefined) return patched(patch);
	return [
		payload.file_path,
		// Gemini's read_many_files takes a list.
		...Object.entries(toolInput(payload))
			.filter(([key]) => PATH_KEYS.has(key))
			.flatMap(([, value]) => value),
	].filter((file): file is string => typeof file === "string" && file !== "");
}
