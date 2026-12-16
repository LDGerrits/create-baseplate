import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gameModel } from "../lib/game.ts";
import { ROBLOX_TYPES } from "../scripts/luau-types.ts";
import { installPackages } from "./deps.ts";
import { GENERATED, namedFiles, type Payload, patched, toolInput } from "./guard.ts";
import { type Format, formatArg, languageServerOn, projectRoot } from "./project.ts";
import { newSkills, skillNote, skillsRead, skillsReadIn } from "./skill-rules.ts";
import { writtenSourceProblems } from "./source-problems.ts";
import {
	changesTree,
	generatedWrites,
	isShell,
	lockTools,
	movesFiles,
	noteWrites,
	runsCheck,
	shellStarted,
	writtenSince,
} from "./written.ts";

const LUAU = /\.luau?$/;
const under = (folders: readonly string[], file: string) => folders.some((folder) => file.startsWith(`${folder}/`));
const lints = (file: string, folders: readonly string[]) => under(folders, file) && /\.luau?$/.test(file);
const mapped = (file: string, roots: readonly string[]) => under(roots, file) && /\.(luau?|json)$/.test(file);
const RESHAPES = /^(projects\/[^/]+\/)?(world\/|[^/]+\.project\.json$)/;
const BIOME = /\.(ts|js|mjs|cjs|json|jsonc)$/;

const MAX_PROBLEMS = 10;

export function editedFiles(payload: Payload): string[] {
	const input = toolInput(payload);
	// Codex reports its edits as one apply_patch call, the patch in `command`.
	if ((payload.tool_name ?? payload.toolName) === "apply_patch") {
		return typeof input.command === "string" ? patched(input.command) : [];
	}
	return namedFiles(payload, input);
}

export function filesToCheck(files: string[], root: string, start: string): string[] {
	const relative = files.map((file) => path.relative(root, path.resolve(start, file)).split(path.sep).join("/"));
	return [...new Set(relative)].filter(
		(file) =>
			!file.startsWith("../") &&
			!path.isAbsolute(file) &&
			(LUAU.test(file) || BIOME.test(file)) &&
			!GENERATED.some(([pattern]) => pattern.test(file)),
	);
}

export function sourcemapFiles(sourcemap: unknown, from: string): string[] {
	const files: string[] = [];
	const visit = (node: { filePaths?: string[]; children?: unknown[] }) => {
		for (const file of node.filePaths ?? []) {
			const at = path.posix.join(from, file.replaceAll("\\", "/"));
			files.push(path.isAbsolute(file) ? file.replaceAll("\\", "/") : at);
		}
		for (const child of node.children ?? []) visit(child as typeof node);
	};
	visit(sourcemap as Parameters<typeof visit>[0]);
	return files;
}

export function sourcemapStale(files: string[], known: Set<string>, root: string, roots: readonly string[]): boolean {
	if (known.size === 0) return false;
	const listed = (file: string) => known.has(file) || known.has(path.posix.join(root.replaceAll("\\", "/"), file));
	return files.some((file) => RESHAPES.test(file) || (mapped(file, roots) && !listed(file)));
}

const regenerateLock = (root: string) =>
	path.join(os.tmpdir(), `baseplate-generate-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`);

export async function regenerated(root: string) {
	const lock = regenerateLock(root);
	for (const until = Date.now() + 10_000; Date.now() < until; ) {
		if (!fs.existsSync(lock) && !fs.existsSync(`${lock}.again`)) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

export function regenerate(root: string) {
	const lock = regenerateLock(root);
	fs.writeFileSync(`${lock}.again`, "");
	for (;;) {
		try {
			fs.mkdirSync(lock);
		} catch {
			if (Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0) < 60_000) return;
			fs.rmSync(lock, { recursive: true, force: true });
			continue;
		}
		try {
			while (fs.existsSync(`${lock}.again`)) {
				fs.rmSync(`${lock}.again`, { force: true });
				spawnSync("mise", ["run", "--quiet", "--skip-deps", "generate"], {
					cwd: root,
					stdio: "ignore",
					shell: process.platform === "win32",
				});
			}
		} finally {
			fs.rmSync(lock, { recursive: true, force: true });
		}
		if (!fs.existsSync(`${lock}.again`)) return;
	}
}

export function editedOutput(format: Format, problems: string[], notes: string[] = []): object | undefined {
	if ((problems.length === 0 && notes.length === 0) || format === "cursor") return undefined;
	const hints = problems.filter((problem) => problem.startsWith("Hint: "));
	const listed = problems.filter((problem) => !problem.startsWith("Hint: "));
	const shown = listed.slice(0, MAX_PROBLEMS);
	if (listed.length > MAX_PROBLEMS) shown.push(`...and ${listed.length - MAX_PROBLEMS} more`);
	shown.push(...hints);
	const found =
		problems.length === 0
			? []
			: [`Problems left in what you just wrote (its formatting is fixed already):\n${shown.join("\n")}`];
	const message = [...notes, ...found].join("\n\n");
	switch (format) {
		case "copilot":
			return { additionalContext: message };
		case "gemini":
			return { hookSpecificOutput: { hookEventName: "AfterTool", additionalContext: message } };
		default:
			return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } };
	}
}

export function biomeProblems(output: string, root: string): string[] {
	return [...output.matchAll(/^::error title=([^,\n]*),file=([^,\n]+),line=(\d+)[^\n]*?::(.*)$/gm)].map(
		([, title, file = "", line, message]) =>
			`${path.relative(root, path.resolve(root, file)).split(path.sep).join("/")}:${line} biome(${title}): ${message}`,
	);
}

export function styluaProblems(output: string, root: string): string[] {
	const problems: string[] = [];
	for (const [, file = "", detail = ""] of output.matchAll(
		/could not format file (.+?): error parsing:\s*\n((?:\s+- .*\n?)*)/g,
	)) {
		const name = path.relative(root, path.resolve(root, file)).split(path.sep).join("/");
		for (const [, message = "", line = ""] of detail.matchAll(/- (.*?) \((\d+):\d+ to [^)]*\)(.*)/g)) {
			problems.push(`${name}:${line} stylua: ${message.trim()}`);
		}
	}
	return problems;
}

interface SeleneDiagnostic {
	type?: string;
	severity?: string;
	code?: string;
	message?: string;
	primary_label?: { filename?: string; span?: { start_line?: number } };
}

export function seleneProblems(output: string): string[] {
	return output.split(/\r?\n/).flatMap((line) => {
		let diagnostic: SeleneDiagnostic;
		try {
			diagnostic = JSON.parse(line) as SeleneDiagnostic;
		} catch {
			return [];
		}
		if (diagnostic.type !== "Diagnostic") return [];
		const file = (diagnostic.primary_label?.filename ?? "").split(path.sep).join("/");
		const at = (diagnostic.primary_label?.span?.start_line ?? 0) + 1;
		return [`${file}:${at} selene(${diagnostic.code ?? "error"}): ${diagnostic.message ?? ""}`];
	});
}

function output(command: string, args: string[], stream: "stdout" | "stderr" | "both"): Promise<string> {
	return new Promise((resolve) => {
		const child = spawn(command, args, { shell: process.platform === "win32", stdio: ["ignore", "pipe", "pipe"] });
		let text = "";
		const take = (chunk: string) => {
			text += chunk;
		};
		if (stream !== "stderr") child.stdout.setEncoding("utf8").on("data", take);
		if (stream !== "stdout") child.stderr.setEncoding("utf8").on("data", take);
		child.on("error", () => resolve(""));
		child.on("close", () => resolve(text));
	});
}

/**
 * The skills to name for these written files. Claude Code, Cursor and Copilot load the path rules in
 * .claude/rules (and their copies) themselves, but only when their own tools touch a file: a file a
 * shell command wrote (`cat > file <<EOF`) loads none, and Codex and Gemini CLI have no such rules.
 */
function skillNotes(root: string, files: string[], payload: Payload, shell: boolean): string[] {
	const native = !shell && process.argv[3] !== "codex" && formatArg(process.argv[2]) !== "gemini";
	const command = toolInput(payload).command;
	if (native) return [];
	const read = shell && typeof command === "string" ? skillsRead(command) : [];
	const notes = newSkills(root, files, payload.session_id, read);
	if (notes.length === 0) return [];
	const readBefore = new Set(skillsReadIn(payload.transcript_path));
	return notes.filter((skill) => !readBefore.has(skill)).map(skillNote);
}

if (import.meta.main && process.argv[2] === "--regenerate") {
	regenerate(process.argv[3] ?? process.cwd());
} else if (import.meta.main) {
	let payload: Payload = {};
	try {
		payload = JSON.parse(fs.readFileSync(0, "utf8")) as Payload;
	} catch {}
	const start = payload.cwd ?? payload.workspace_roots?.[0] ?? process.cwd();
	const root = projectRoot(start);
	if (root === undefined) process.exit(0);
	const replyFormat = formatArg(process.argv[2]);
	const shell = isShell(payload);
	let written: string[];
	let raw: string[];
	let overwritten: string[] = [];
	let moved = false;
	if (shell) {
		const input = toolInput(payload);
		const command = typeof input.command === "string" ? input.command : (payload.command ?? "");
		const since = shellStarted(root);
		if (since === undefined) process.exit(0);
		raw = writtenSince(root, since);
		if (raw.length > 0) noteWrites(root);
		// What a checkout, pull or merge brings in is someone else's work.
		if (changesTree(command)) process.exit(0);
		if (runsCheck(command)) {
			const covered = filesToCheck(raw, root, root).filter((file) => fs.existsSync(path.join(root, file)));
			const ran =
				covered.length === 0
					? []
					: [
							`This command ran the check, which covers the ${covered.length === 1 ? "file" : `${covered.length} files`} it wrote, so the edit hook left ${covered.length === 1 ? "it" : "them"} to it.`,
						];
			const output = editedOutput(replyFormat, [], [...skillNotes(root, raw, payload, true), ...ran]);
			if (output !== undefined) console.log(JSON.stringify(output));
			process.exit(0);
		}
		overwritten = generatedWrites(command, raw);
		written = filesToCheck(raw, root, root);
		moved = movesFiles(command);
	} else {
		raw = editedFiles(payload).map((file) => path.relative(root, path.resolve(start, file)).split(path.sep).join("/"));
		if (raw.length > 0) noteWrites(root);
		written = filesToCheck(raw, root, root);
	}
	const locked = [...overwritten, ...lockTools(root, raw)];
	const notes = skillNotes(root, raw, payload, shell);
	// Who type-checks a write: Claude Code's language server sees what its edit tools write; nothing
	// does for a shell command, Codex's apply_patch or the other tools' edits. Cursor shows the agent
	// nothing a hook says, so a type check there would only cost time.
	const noServer =
		shell ||
		replyFormat !== "claude" ||
		(payload.tool_name ?? payload.toolName) === "apply_patch" ||
		process.argv[3] === "codex" ||
		!languageServerOn(root);
	const wantsTypes = noServer && replyFormat !== "cursor";
	const files = written.filter((file) => fs.existsSync(path.join(root, file)));
	if (files.length === 0) {
		if (moved)
			spawn(process.execPath, [import.meta.filename, "--regenerate", root], {
				detached: true,
				stdio: "ignore",
			}).unref();
		const reply = editedOutput(replyFormat, locked, notes);
		if (reply !== undefined) console.log(JSON.stringify(reply));
		process.exit(0);
	}
	process.chdir(root);
	installPackages(root, 20_000);

	const model = gameModel(root);
	const luau = files.filter((file) => LUAU.test(file));
	const other = files.filter((file) => BIOME.test(file));
	const problems: string[] = [...locked];
	const [stylua, biome] = await Promise.all([
		luau.length === 0 ? "" : output("stylua", luau, "stderr"),
		other.length === 0
			? ""
			: output(
					"biome",
					[
						"check",
						"--write",
						"--reporter=github",
						"--no-errors-on-unmatched",
						"--files-ignore-unknown=true",
						...other,
					],
					"stdout",
				),
	]);
	const unparsed = styluaProblems(stylua, root);
	problems.push(...unparsed, ...biomeProblems(biome, root));
	const linted = luau.filter(
		(file) => lints(file, [...model.roots, ...model.tests]) && !unparsed.some((p) => p.startsWith(`${file}:`)),
	);
	if (linted.length > 0) {
		problems.push(
			...seleneProblems(await output("selene", ["--display-style=json2", "--no-summary", ...linted], "stdout")),
		);
	}
	problems.push(...writtenSourceProblems(root, linted));
	const known = new Set<string>();
	for (const from of [
		".",
		...(fs.existsSync("projects") ? fs.readdirSync("projects").map((p) => `projects/${p}`) : []),
	]) {
		try {
			const sourcemap: unknown = JSON.parse(fs.readFileSync(path.join(from, "sourcemap.json"), "utf8"));
			for (const file of sourcemapFiles(sourcemap, from === "." ? "" : from)) known.add(file);
		} catch {}
	}
	if (linted.length > 0 && wantsTypes) {
		// A new clone or worktree has neither the sourcemap nor Roblox's types until `generate` writes them.
		if (known.size === 0 || !fs.existsSync(ROBLOX_TYPES) || sourcemapStale(files, known, root, model.roots))
			regenerate(root);
		await regenerated(root);
		const analyzed = await output(
			"node",
			[
				".baseplate/tooling/scripts/each-place.ts",
				"--parallel",
				"node {root}/.baseplate/tooling/scripts/analyze.ts",
				"--",
				...linted,
			],
			"both",
		);
		problems.unshift(
			...new Set(analyzed.split(/\r?\n/).filter((line) => line.trim() !== "" && !line.startsWith("──"))),
		);
	} else if (sourcemapStale(files, known, root, model.roots)) {
		spawn(process.execPath, [import.meta.filename, "--regenerate", root], { detached: true, stdio: "ignore" }).unref();
	}
	const reply = editedOutput(replyFormat, problems, notes);
	if (reply !== undefined) console.log(JSON.stringify(reply));
}
