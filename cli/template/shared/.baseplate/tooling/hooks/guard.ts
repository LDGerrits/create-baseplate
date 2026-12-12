import fs from "node:fs";
import path from "node:path";
import { type GameSettings, gameProjectOf, gameRoot, gameSettings, languageOf, RECORD_FILE } from "../lib/game.ts";
import { checkKnownRaised, checkOffAdded, rulesTurnedOff } from "../lib/rules.ts";
import { KIT_TOOLS_MOVE, kitToolsOf, miseVersions } from "../lib/tool-pins.ts";
import { type Format, formatArg, projectRoot } from "./project.ts";
import { base, commandsIn, commandWords, runsScript } from "./shell-words.ts";
import { writesTooling } from "./tooling-writes.ts";
import { isShell, stampShell } from "./written.ts";

export interface Payload {
	cwd?: string;
	session_id?: string; // Claude Code, Codex and Gemini CLI
	transcript_path?: string; // Claude Code, Codex and Gemini CLI: the session so far, as JSON lines
	hook_event_name?: string;
	tool_name?: string; // Claude Code, Codex, Cursor and Gemini CLI
	tool_input?: Record<string, unknown>;
	toolName?: string; // Copilot
	toolArgs?: unknown; // Copilot: the arguments, as an object or a JSON string
	command?: string; // Cursor's beforeShellExecution
	file_path?: string; // Cursor's beforeReadFile
	workspace_roots?: string[]; // Cursor
}

const TYPESCRIPT = languageOf(gameRoot()) === "typescript";

export function generatedFiles(settings: GameSettings): [RegExp, string][] {
	const world = settings.managed === "full";
	return [
		[/^(projects\/[^/]+\/)?build\//, "builds write it: run `mise run build` or `mise run check`"],
		...(TYPESCRIPT
			? ([[/^(out|include)\//, "the compiler writes it: edit its TypeScript source and run `mise run check`"]] as [
					RegExp,
					string,
				][])
			: []),
		TYPESCRIPT
			? [/^node_modules\//, "pnpm writes it: `pnpm add <package>`, or a patch with `pnpm patch`"]
			: [/^node_modules\//, "the project's package manager writes it from its package.json: run `mise run install`"],
		...(TYPESCRIPT
			? []
			: ([
					[
						/^(Packages|ServerPackages|DevPackages)\//,
						"Wally installs it from wally.toml: add or change the package there and run `mise run install`",
					],
					[/^wally\.lock$/, "Wally writes it: change wally.toml and run `mise run install`"],
					[
						/^\.luau-lsp\//,
						".baseplate/tooling/scripts/packages.ts fetches it for the pinned luau-lsp: run `mise run generate`",
					],
				] as [RegExp, string][])),
		[
			settings.template ? /^\.baseplate\/(?!tooling\/|project\.json$)/ : /^\.baseplate\/(?!project\.json$)/,
			"it is Baseplate's: its tooling, which `create-baseplate sync` replaces whole, and its records. To change what the check does, ask the user: the game's settings are in .baseplate/project.json and the game's own tasks in mise.toml, which take precedence over Baseplate's",
		],
		[
			settings.adopted
				? /^baseplate\.(game|test)\.project\.json$/
				: world
					? /^((projects\/[^/]+\/)?(game|test|world)|test\.[^/]+)\.project\.json$/
					: /^((projects\/[^/]+\/)?(game|test)|test\.[^/]+)\.project\.json$/,
			`.baseplate/tooling/scripts/game-project.ts writes it from ${TYPESCRIPT ? (settings.adopted ? "the project's own project file" : "default.project.json") : "the code's project file"}${world ? " and world/" : ""}: run \`mise run check\``,
		],
		...(TYPESCRIPT
			? world
				? ([
						[
							/^(projects\/[^/]+\/)?src\/world\.d\.ts$/,
							"`mise run generate` writes it from world/: change world/ and run `mise run check`",
						],
					] as [RegExp, string][])
				: []
			: ([
					[
						/^(projects\/[^/]+\/)?sourcemap\.json$/,
						`Rojo writes it from ${gameProjectOf(gameRoot())} for luau-lsp: change the code${world ? " or world/" : ""} and run \`mise run generate\``,
					],
				] as [RegExp, string][])),
	];
}

const SETTINGS = gameSettings(gameRoot());

export const GENERATED = generatedFiles(SETTINGS);

const SECRET_IN_COMMAND = /(^|[\s/'"<=`(])\.env(\.(?!example\b)[\w.-]+)?(?=$|[\s'"`\\;|&)])/;
// A glob counts too, as Gemini's read_many_files takes: `.env*` or `.env.*` reaches the keys.
const isSecretFile = (file: string) => /(^|[/\\])\.env(\.(?!example$)[\w.*-]+|\*+)?$/.test(file);
const SECRET =
	".env holds secret keys: don't print it. .env.example lists the names it can hold; ask the user which are set.";

const ADD = { pnpm: "pnpm add", npm: "npm install", yarn: "corepack yarn add", bun: "bun add" } as const;

/** The commands of `command` as the words each one runs, past what only runs it (`sudo`, `mise x --`). */
const commandsRun = (command: string, runners = true) =>
	commandsIn(command).map((words) => commandWords(words, runners));

/** Commands that only show or search text, so a flag or a name among their words is not run. */
const SHOWS = new Set([
	"echo",
	"printf",
	"grep",
	"egrep",
	"rg",
	"cat",
	"less",
	"man",
	"head",
	"tail",
	"sed",
	"awk",
	"git",
	"gh",
]);

/**
 * Whether a command publishes: the script, or the task however mise is asked to run it
 * (`mise run -q publish`, `mise r 'publish'`, `mise publish`, a pattern such as `publi*`). Only
 * mise's own arguments count, not those after `--`, which go to the task. Only a command that runs
 * mise counts, not text that names it (a commit message, a pull request's body, an `echo`).
 */
function publishes(command: string): boolean {
	if (runsScript(command, "publish.ts")) return true;
	for (const [first = "", ...rest] of commandsRun(command)) {
		const name = base(first);
		if (name === "rojo" && rest.find((word) => !word.startsWith("-")) === "upload") return true;
		if (name !== "mise") continue;
		const dash = rest.indexOf("--");
		const words = dash === -1 ? rest : rest.slice(0, dash);
		const matches = (word: string) =>
			new RegExp(
				`^${word
					.replace(/[.+^${}()|[\]\\]/g, "\\$&")
					.replaceAll("*", ".*")
					.replaceAll("?", ".")}$`,
			).test("publish");
		if (words.some((word) => word === "publish" || (/[*?]/.test(word) && matches(word)))) return true;
	}
	return false;
}

const HOOKS = ".githooks";

/** Whether a command turns the commit hook off: `--no-verify`, `HUSKY=0`, or a `core.hooksPath` other than ours. */
function skipsCommitHook(command: string): "verify" | "hook" | undefined {
	for (const raw of commandsIn(command)) {
		const words = commandWords(raw);
		const [first = "", ...rest] = words;
		const name = base(first);
		const lead = raw.slice(0, raw.length - words.length);
		if ([...lead, ...(name === "export" ? rest : [])].includes("HUSKY=0")) return "hook";
		if (name !== "git") continue;
		const at = rest.indexOf("commit");
		if (
			at !== -1 &&
			rest.slice(at + 1).some((word) => /^--no-v[a-z-]*$/.test(word) || /^-[A-Za-z]*n[A-Za-z]*$/.test(word))
		) {
			return "verify";
		}
		for (const [i, word] of rest.entries()) {
			if (/^--unset(-all)?$/.test(word) && rest.slice(i + 1).includes("core.hooksPath")) return "hook";
			const set = /^core\.hooksPath=(.*)$/.exec(word);
			if (set !== null && set[1] !== HOOKS) return "hook";
			if (
				word === "core.hooksPath" &&
				rest[i + 1] !== undefined &&
				!rest[i + 1]?.startsWith("-") &&
				rest[i + 1] !== HOOKS
			) {
				return "hook";
			}
		}
	}
	return undefined;
}

function checkCommand(command: string, settings: GameSettings): string | undefined {
	const skipped = skipsCommitHook(command);
	if (skipped === "verify") {
		return "The commit hook runs the check on what you commit; commit without --no-verify, and fix what it reports.";
	}
	if (publishes(command)) {
		return settings.managed === "full"
			? "Publishing replaces the game players join. Only a person publishes, with `mise run publish` or a tag (see `mise run doc publishing`): tell the user it's ready."
			: "Publishing replaces the game players join. Only a person publishes, from Studio: tell the user it's ready.";
	}
	const commands = commandsRun(command);
	if (
		runsScript(command, "baseline.ts") ||
		commands.some(([first = "", ...rest]) => !SHOWS.has(base(first)) && rest.includes("--baseline"))
	) {
		return ".baseplate/tooling/scripts/baseline.ts makes the check let through what fails now, which is the user's call: fix what the check reports, or ask the user.";
	}
	if (runsScript(command, "with-env.ts")) {
		return ".baseplate/tooling/scripts/with-env.ts hands .env's keys to the command after it; only mise's tasks run it. Run the task that needs them (`mise run test:engine`, `ui`, `errors`), or ask the user.";
	}
	if (skipped === "hook") return "Leave the commit hook on; commit normally and fix what it reports.";
	if (
		commands.some(
			([first = "", pkg, change, ...rest]) =>
				["npm", "pnpm", "yarn", "bun"].includes(base(first)) &&
				pkg === "pkg" &&
				(change === "set" || change === "delete") &&
				rest.some((word) => /\bbaseplate\b/.test(word)),
		)
	) {
		return "`.baseplate/project.json` records what the user chose, including the check's steps and rules they turn off: only the user changes it.";
	}
	if (!settings.template && writesTooling(command)) {
		return ".baseplate/ is Baseplate's: its tooling, which `create-baseplate sync` replaces whole, and its records. Leave it as it is; to change what the check does, ask the user.";
	}
	const manager = settings.packageManager;
	const others = ["pnpm", "npm", "yarn", "bun"].filter((name) => name !== manager);
	if (
		commands.some(
			([first = "", change = ""]) =>
				others.includes(base(first)) && /^(i|install|add|ci|remove|rm|uninstall|update|up)$/.test(change),
		)
	) {
		return TYPESCRIPT
			? manager === "pnpm"
				? "This project's packages are pnpm's: `pnpm add <package>` (or `pnpm add -D`), `pnpm install --frozen-lockfile`."
				: `This project's packages are ${manager}'s: add one with \`${ADD[manager]} <package>\`; \`mise run install\` installs them.`
			: `The game's Roblox packages are Wally's: add them to wally.toml and run \`mise run install\`. The Node tools the check runs are Baseplate's, in .baseplate/tooling: \`create-baseplate sync\` updates them.`;
	}
	const compiler = settings.compiler;
	if (
		commandsRun(command, false).some(([first = "", second]) => {
			const name = base(first);
			return (
				name === "npx" ||
				name === "bunx" ||
				(TYPESCRIPT && compiler !== "rbxtsc" && name === "rbxtsc") ||
				(name === "pnpm" && second === "dlx") ||
				(name === "bun" && second === "x")
			);
		})
	) {
		return TYPESCRIPT
			? `\`mise run check\` compiles with ${compiler === "rbxtsc" ? "rbxtsc" : "Sloptor"}; run other tools by name: mise puts both the npm ones and its own on the PATH (\`mise x -- <tool>\` where your shell doesn't activate mise).`
			: "Run the project's tools by name: mise puts both the npm ones and its own on the PATH (`mise x -- <tool>` where your shell doesn't activate mise).";
	}
	if (
		commands.some((words) =>
			words
				.slice(0, 3)
				.some(
					(word, i) =>
						["forge", "rbx-forge"].includes(base(word)) &&
						/^(up|start|down|restart|stop|open)$/.test(words[i + 1] ?? ""),
				),
		)
	) {
		const studio =
			settings.managed === "full"
				? "Open, restart and end Studio with `mise run studio`, `mise run studio:restart` and `mise run studio:stop`"
				: "Open and end Studio with `mise run studio` and `mise run studio:stop`";
		return `${studio}: they work out whose session it is, which Studio to drive and how to clear what a killed session left, and never end a session the user runs. \`forge status\`, \`forge logs\` and \`forge show\` are fine.`;
	}
	if (
		commands.some(
			([first = "", change = ""]) =>
				["rokit", "aftman", "foreman"].includes(base(first)) && /^(add|install|init|update)$/.test(change),
		)
	) {
		return "This project's tools are mise's: pin a tool in mise.toml, then `mise lock` and `mise install`.";
	}
	const plain = !/["'`$\\]|\b(python3?|node|bun|deno|ruby|perl|sh|bash|zsh|pwsh)(\s+-\w+)*\s+-[ce]\b/.test(command);
	const parts = plain ? command.split(/;|&&|\|\||\n/) : [command];
	if (parts.some((part) => SECRET_IN_COMMAND.test(part) && !leavesSecretUnread(part))) return SECRET;
	return undefined;
}

// Codex reports file edits as an apply_patch command; its file names follow these markers.
export const patched = (patch: string) =>
	[...patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)].map((m) =>
		(m[1] ?? m[2] ?? "").trim(),
	);

export function leavesSecretUnread(part: string): boolean {
	const command = part.trim();
	if (!/[$`|;&<()]/.test(command)) {
		if (
			!/['"]/.test(command) &&
			/^(ls|test|\[|stat|touch|rm|git\s+(check-ignore|status|ls-files|rm))(?=\s|$)/.test(command)
		) {
			return true;
		}
		if (/^git\s+log(?=\s)/.test(command) && !/\s(-p|--patch|-u)(?=\s|$)/.test(command)) return true;
		if (/^(echo|printf)(?=\s)/.test(command)) return true;
		if (/^(grep|rg)(?=\s)/.test(command)) {
			const args = command
				.split(/\s+/)
				.slice(1)
				.filter((arg) => !arg.startsWith("-"))
				.map((arg) => arg.replace(/^['"]|['"]$/g, ""));
			if (args.length >= 2 && !args.slice(1).some((arg) => SECRET_IN_COMMAND.test(arg))) return true;
		}
	}
	const written = command
		.replace(/>>?\s*\S*\.env[\w.-]*/g, "")
		.replace(/^((cp|mv)\b(\s+-\w+)*\s+(\S+\s+)+)\S*\.env[\w.-]*\s*$/, "$1");
	return !SECRET_IN_COMMAND.test(written);
}

// Tools that only read: generated files are fine to read, `.env` isn't. Names across the tools:
// Read, Grep and Glob (Claude Code, Cursor), view (Copilot), read_file (Gemini CLI).
const READS = /read|grep|glob|search|list|^ls$|view|fetch/i;
// The argument that names the file, across the tools' edit and read tools: file_path (Claude Code,
// Gemini CLI), path (Copilot), notebook_path (Claude Code), target_file (Cursor's own tools).
const PATH_KEYS = new Set(["file_path", "path", "paths", "include", "notebook_path", "target_file", "filePath"]);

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

export function namedFiles(payload: Payload, input = toolInput(payload)): string[] {
	return [
		payload.file_path,
		// Gemini's read_many_files takes a list.
		...Object.entries(input)
			.filter(([key]) => PATH_KEYS.has(key))
			.flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
			.filter((value): value is string => typeof value === "string"),
	].filter((file): file is string => file !== undefined && file !== "");
}

// Roblox Studio's MCP server reaches the live game. Each agent tool names its tools its own way
// (mcp__Roblox_Studio__execute_luau, Roblox_Studio-execute_luau, execute_luau): the tool is the end.
const STUDIO_TOOL = /(?:^|[_\-:/.])(open_cloud_invoke|execute_luau|multi_edit|create_skill|edit_skill)$/;
const WRITES_CODE_IN_JSON =
	/\.Source\s*=(?!=)|Instance\.new\(\s*\\?["'](Script|LocalScript|ModuleScript)\\?["']|UpdateSourceAsync/;
const CODE_IN_FILES =
	"The game's code is Luau files in `src/` (and `projects/`, in a multi-place game), which Rojo serves to Studio: edit the files, not scripts in Studio, where the next sync overwrites the edit and the check never sees it. Build instances (parts, models, lighting) in Studio; write code on disk.";
const LIVE_LUAU =
	/DataStoreService|MemoryStoreService|MessagingService|GetSecret|RequestAsync|PostAsync|HttpService\W[\s\S]*GetAsync/;

function checkStudioTool(tool: string, name: string, input: Record<string, unknown>): string | undefined {
	if ((tool === "create_skill" || tool === "edit_skill") && /roblox/i.test(name)) {
		return "Studio's skills belong to the user's Roblox account and load in every place they open, so only the user changes them. Put guidance for this game in AGENTS.md or a skill in .agents/skills/, or tell the user what you would change.";
	}
	if (tool === "create_skill" || tool === "edit_skill") return undefined;
	// Other MCP servers have tools of this common name; only Studio's edits scripts in the place.
	if (tool === "multi_edit") return /roblox/i.test(name) ? CODE_IN_FILES : undefined;
	if (tool === "open_cloud_invoke") {
		return "Open Cloud acts on the live game: publishing, restarting servers, products, player data. Only a person does that: tell the user what you would run and why.";
	}
	if (WRITES_CODE_IN_JSON.test(JSON.stringify(input))) return CODE_IN_FILES;
	if (LIVE_LUAU.test(JSON.stringify(input))) {
		return "Run in Studio, this Luau reaches the published game's real player data or the internet. Test data code in a spec (`mise run test`), or ask the user to run it.";
	}
	return undefined;
}

const CONFIG_FILE = /^(eslint\.config\.[cm]?[jt]s|selene\.toml|biome\.jsonc?|\.?stylua\.toml)$/;
const CONFIG_REASON =
	"is a tool's config, and the check leaves that tool out without it: edit it, but don't delete or move it. Only the user changes which tools the game uses.";
const removesFiles = /^(rm|mv|unlink|del|erase|rmdir|Remove-Item|Move-Item|ri|mi)$/i;

function configRemoved(command: string, root: string, start: string): string | undefined {
	for (const raw of commandsIn(command)) {
		let [first = "", ...rest] = commandWords(raw);
		if (base(first) === "git") [first = "", ...rest] = rest;
		if (!removesFiles.test(base(first))) continue;
		for (const token of rest) {
			if (token.startsWith("-") || token === "") continue;
			const name = token.split(/[\\/]/).at(-1) ?? "";
			let named = [name];
			if (/[*?]/.test(name)) {
				const glob = new RegExp(
					`^${name
						.replace(/[.+^${}()|[\]\\]/g, "\\$&")
						.replaceAll("*", ".*")
						.replaceAll("?", ".")}$`,
				);
				try {
					named = fs.readdirSync(path.dirname(path.resolve(start, token))).filter((file) => glob.test(file));
				} catch {
					named = [];
				}
			}
			for (const file of named) {
				const at = path.resolve(start, path.dirname(token), file);
				if (CONFIG_FILE.test(file) && path.dirname(at) === root && fs.existsSync(at)) return file;
			}
		}
	}
	return undefined;
}

const replaced = (text: string, old: string, now: string, all = false) =>
	old === "" || !text.includes(old) ? text : all ? text.replaceAll(old, () => now) : text.replace(old, () => now);

function hunksOf(patch: string, file: string): [string, string][] {
	const hunks: [string, string][] = [];
	let inFile = false;
	let old: string[] = [];
	let now: string[] = [];
	let open = false;
	const close = () => {
		if (open) hunks.push([old.join("\n"), now.join("\n")]);
		old = [];
		now = [];
		open = false;
	};
	for (const line of patch.split("\n")) {
		const header = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/.exec(line);
		if (header !== null || line.startsWith("*** ")) {
			close();
			inFile = header !== null && header[1]?.trim() === file;
			continue;
		}
		if (!inFile) continue;
		if (line.startsWith("@@")) close();
		else if (line.startsWith("-")) (open = true), old.push(line.slice(1));
		else if (line.startsWith("+")) (open = true), now.push(line.slice(1));
		else if (line.startsWith(" ")) (open = true), old.push(line.slice(1)), now.push(line.slice(1));
	}
	close();
	return hunks;
}

function aftersOf(
	payload: Payload,
	input: Record<string, unknown>,
	file: string,
	named: string,
): { current: string; afters: string[] } {
	let current = "";
	try {
		current = fs.readFileSync(file, "utf8");
	} catch {}
	const afters: string[] = [];
	if (typeof input.content === "string") afters.push(input.content);
	if (typeof input.new_string === "string") {
		afters.push(replaced(current, String(input.old_string ?? ""), input.new_string, input.replace_all === true));
	}
	if (Array.isArray(input.edits)) {
		let text = current;
		for (const edit of input.edits as { old_string?: unknown; new_string?: unknown; replace_all?: unknown }[]) {
			if (typeof edit.new_string === "string") {
				text = replaced(text, String(edit.old_string ?? ""), edit.new_string, edit.replace_all === true);
			}
		}
		afters.push(text);
	}
	const command = payload.command ?? (typeof input.command === "string" ? input.command : undefined);
	if ((payload.tool_name ?? payload.toolName) === "apply_patch" && command !== undefined) {
		let text = current;
		for (const [old, now] of hunksOf(command, named)) {
			text = replaced(text, old, now);
		}
		afters.push(text);
	}
	return { current, afters };
}

function rulesReason(
	payload: Payload,
	input: Record<string, unknown>,
	file: string,
	named: string,
): string | undefined {
	const { current, afters } = aftersOf(payload, input, file, named);
	const stepsOff = [...new Set(afters.flatMap((after) => checkOffAdded(current, after)))];
	if (stepsOff.length > 0) {
		return `Turning off the check's step ${stepsOff.map((step) => `\`${step}\``).join(", ")} is the user's call: fix what it reports, or ask the user whether this project should skip it (\`check.off\` in .baseplate/project.json). Taking a step out of that list, to turn it back on, is fine.`;
	}
	const raised = [...new Set(afters.flatMap((after) => checkKnownRaised(current, after)))];
	if (raised.length > 0) {
		return `Recording more problems for the check to let through (${raised.join(", ")}) is the user's call: fix what it reports, or ask the user (\`check.known\` in .baseplate/project.json). Lowering a count or removing an entry, once problems are fixed, is fine.`;
	}
	const off = [...new Set(afters.flatMap((after) => rulesTurnedOff(current, after)))];
	if (off.length === 0) return undefined;
	return `Turning off the check's rule ${off.map((rule) => `\`${rule}\``).join(", ")} is the user's call: fix what it reports, or ask the user whether this game should drop it (\`rules\` in .baseplate/project.json). Removing \`start\` there turns off every convention rule too.`;
}

const kitToolReason = (name: string, built: string) =>
	`${name} is a tool Baseplate's tooling runs, at ${built}, the version it was built for, and may not work with another: leave its pin. ${KIT_TOOLS_MOVE}, which is the user's call.`;

function kitToolsReason(
	payload: Payload,
	input: Record<string, unknown>,
	file: string,
	named: string,
	kitTools: Record<string, string>,
): string | undefined {
	const { current, afters } = aftersOf(payload, input, file, named);
	const before = miseVersions(current);
	for (const after of afters) {
		const now = miseVersions(after);
		for (const [name, built] of Object.entries(kitTools)) {
			const pinned = now.get(name);
			if (pinned !== undefined && pinned !== before.get(name) && pinned !== built) return kitToolReason(name, built);
		}
	}
	return undefined;
}

function kitToolNamed(word: string, kitTools: Record<string, string>): { name: string; version?: string } | undefined {
	const [tool = "", version] = word.toLowerCase().split("@");
	const name = Object.keys(kitTools).find((one) => {
		const repo = one.toLowerCase().replace(/^[\w-]+:/, "");
		return tool === one.toLowerCase() || tool === repo || tool.endsWith(`:${repo}`) || tool === repo.split("/").at(-1);
	});
	return name === undefined ? undefined : { name, ...(version === undefined ? {} : { version }) };
}

function kitToolsCommandReason(command: string, kitTools: Record<string, string>): string | undefined {
	for (const [first = "", verb = "", ...words] of commandsIn(command).map((one) => commandWords(one))) {
		if (base(first) !== "mise" || !["use", "u", "upgrade", "up"].includes(verb)) continue;
		const tools = words.filter((word) => !word.startsWith("-"));
		const named = tools.map((word) => kitToolNamed(word, kitTools)).find((tool) => tool !== undefined);
		if (verb === "use" || verb === "u") {
			if (words.some((word) => /^(-g|--global|--rm|--remove)(=|$)/.test(word))) continue;
			if (named !== undefined && named.version !== kitTools[named.name])
				return kitToolReason(named.name, kitTools[named.name] ?? "");
			continue;
		}
		if (!words.includes("--bump")) continue;
		if (named !== undefined) return kitToolReason(named.name, kitTools[named.name] ?? "");
		if (tools.length === 0) {
			return `\`mise upgrade --bump\` would move the tools Baseplate's tooling runs (${Object.keys(kitTools).join(", ")}) off the versions it was built for. Name the tools to bump, others than those. ${KIT_TOOLS_MOVE.replace(" it ", " them ")}, which is the user's call.`;
		}
	}
	return undefined;
}

export function guardReason(
	payload: Payload,
	root: string,
	start: string,
	settings: GameSettings = gameSettings(root),
): string | undefined {
	const checkFile = (file: string): string | undefined => {
		const relative = path.relative(root, path.resolve(start, file)).split(path.sep).join("/");
		for (const [pattern, fix] of generatedFiles(settings)) {
			if (pattern.test(relative)) return `${relative} is generated, so edits to it are overwritten; ${fix}.`;
		}
		return undefined;
	};
	const toolName = payload.tool_name ?? payload.toolName;
	const input = toolInput(payload);
	const configAt = (file: string) => {
		const at = path.resolve(start, file);
		return path.dirname(at) === root && CONFIG_FILE.test(path.basename(at)) && fs.existsSync(at)
			? path.basename(at)
			: undefined;
	};
	const command = payload.command ?? (typeof input.command === "string" ? input.command : undefined);
	const files = namedFiles(payload, input);
	const studioTool = toolName === undefined ? undefined : STUDIO_TOOL.exec(toolName)?.[1];

	if (studioTool !== undefined) return checkStudioTool(studioTool, toolName ?? "", input);
	// Its `command` is the MCP server's launch command, not something the agent runs.
	if (payload.hook_event_name === "beforeMCPExecution") return undefined;

	if (command !== undefined) {
		const config = configRemoved(command, root, start);
		if (config !== undefined) return `${config} ${CONFIG_REASON}`;
	}
	if (toolName !== undefined && /delete|remove|move|rename/i.test(toolName) && !READS.test(toolName)) {
		const config = files.map(configAt).find((file) => file !== undefined);
		if (config !== undefined) return `${config} ${CONFIG_REASON}`;
	}
	if (toolName === "apply_patch" && command !== undefined) {
		// A file the patch deletes, or the one it moves (the line `*** Move to:` follows its `*** Update File:`).
		let current = "";
		const gone = command
			.split("\n")
			.flatMap((line) => {
				const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line);
				if (header !== null) {
					current = (header[2] ?? "").trim();
					return header[1] === "Delete" ? [current] : [];
				}
				return line.startsWith("*** Move to:") ? [current] : [];
			})
			.map(configAt)
			.find((file) => file !== undefined);
		if (gone !== undefined) return `${gone} ${CONFIG_REASON}`;
	}

	if (payload.hook_event_name === "beforeReadFile" || (toolName !== undefined && READS.test(toolName))) {
		return files.some(isSecretFile) ? SECRET : undefined;
	}
	const record = path.join(root, RECORD_FILE);
	const patchesRecord =
		toolName === "apply_patch" &&
		command !== undefined &&
		patched(command).some((file) => path.resolve(start, file).toLowerCase() === record.toLowerCase());
	if (patchesRecord || files.some((file) => path.resolve(start, file).toLowerCase() === record.toLowerCase())) {
		const reason = rulesReason(payload, input, record, path.relative(start, record).split(path.sep).join("/"));
		if (reason !== undefined) return reason;
	}
	const kitTools = kitToolsOf(root);
	if (kitTools !== undefined) {
		const mise = path.join(root, "mise.toml");
		const patchesMise =
			toolName === "apply_patch" &&
			command !== undefined &&
			patched(command).some((file) => path.resolve(start, file).toLowerCase() === mise.toLowerCase());
		if (patchesMise || files.some((file) => path.resolve(start, file).toLowerCase() === mise.toLowerCase())) {
			const reason = kitToolsReason(
				payload,
				input,
				mise,
				path.relative(start, mise).split(path.sep).join("/"),
				kitTools,
			);
			if (reason !== undefined) return reason;
		}
		if (command !== undefined && toolName !== "apply_patch") {
			const reason = kitToolsCommandReason(command, kitTools);
			if (reason !== undefined) return reason;
		}
	}
	if (toolName === "apply_patch" && command !== undefined) {
		return patched(command)
			.map(checkFile)
			.find((r) => r !== undefined);
	}
	return (
		files.map(checkFile).find((r) => r !== undefined) ??
		(command === undefined ? undefined : checkCommand(command, settings))
	);
}

export function guardOutput(format: Format, reason: string | undefined): object | undefined {
	switch (format) {
		case "cursor":
			// Cursor wants an answer either way. "allow" is the weakest vote: any other hook's "ask" or
			// "deny" wins over it, and it doesn't skip Cursor's own approval of commands.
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

function readPayload(): Payload {
	try {
		return JSON.parse(fs.readFileSync(0, "utf8")) as Payload;
	} catch {
		return {};
	}
}

if (import.meta.main) {
	const payload = readPayload();
	const start = payload.cwd ?? payload.workspace_roots?.[0] ?? process.cwd();
	const root = projectRoot(start) ?? start;
	const reason = guardReason(payload, root, start);
	if (reason === undefined && isShell(payload)) stampShell(root);
	const output = guardOutput(formatArg(process.argv[2]), reason);
	if (output !== undefined) console.log(JSON.stringify(output));
}
