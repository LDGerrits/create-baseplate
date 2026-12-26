import fs from "node:fs";
import path from "node:path";
import { type GameSettings, gameSettings, RECORD_FILE } from "../lib/game.ts";
import { checkKnownRaised, checkOffAdded } from "../lib/rules.ts";
import { KIT_TOOLS_MOVE, kitToolsOf, miseVersions } from "../lib/tool-pins.ts";
import { generatedFiles, TYPESCRIPT } from "./generated.ts";
import { KILLS_BY_NAME, killsByName } from "./kills.ts";
import { hookCommandReason, hookEditReason, hookFiles } from "./own-hooks.ts";
import {
	commandOf,
	isShell,
	namedFiles,
	type Payload,
	patchOf,
	readPayload,
	startOf,
	toolInput,
	toolOf,
} from "./payload.ts";
import { type Format, formatArg, projectRoot, realPath } from "./project.ts";
import { showsSecret } from "./secrets.ts";
import {
	base,
	commandWords,
	gitCommand,
	globRegExp,
	type Placed,
	pastFlags,
	placed,
	runsScript,
} from "./shell-words.ts";
import { writesTooling } from "./tooling-writes.ts";
import { stampShell } from "./written.ts";

// A glob counts too, as Gemini's read_many_files takes: `.env*` or `.env.*` reaches the keys.
const isSecretFile = (file: string) => /(^|[/\\])\.env(\.(?!example$)[\w.*-]+|\*+)?$/.test(file);
const SECRET =
	".env holds secret keys: don't print it. .env.example lists the names it can hold; ask the user which are set.";

const ADD = { pnpm: "pnpm add", npm: "npm install", yarn: "corepack yarn add", bun: "bun add" } as const;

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
function publishes(commands: Placed[]): boolean {
	if (runsScript(commands, "publish.ts")) return true;
	return commands.some(({ words: [first = "", ...rest] }) => {
		const name = base(first);
		if (name === "rojo") return rest.find((word) => !word.startsWith("-")) === "upload";
		if (name !== "mise") return false;
		const dash = rest.indexOf("--");
		const words = dash === -1 ? rest : rest.slice(0, dash);
		return words.some((word) => word === "publish" || (/[*?]/.test(word) && globRegExp(word).test("publish")));
	});
}

const HOOKS = ".githooks";

/** Whether a command turns the hooks of a commit or a push off: `--no-verify`, `HUSKY=0`, or a `core.hooksPath` other than ours. */
function skipsGitHook(commands: Placed[]): "verify" | "hook" | undefined {
	for (const { command, words } of commands) {
		const [first = "", ...rest] = words;
		const name = base(first);
		const lead = command.words.slice(0, command.words.length - words.length);
		if ([...lead, ...(name === "export" ? rest : [])].includes("HUSKY=0")) return "hook";
		if (name !== "git") continue;
		const [verb, ...flags] = gitCommand(words).args;
		// `-n` among short flags, before one that takes the rest as its value (`-m"note"`).
		const own = flags.filter((_, i) => !/^(-[a-zA-Z]*[mF]|--message|--file)$/.test(flags[i - 1] ?? ""));
		if (verb === "push" && own.some((flag) => /^--no-v[a-z-]*$/.test(flag))) return "verify";
		if (verb === "commit" && own.some((flag) => /^--no-v[a-z-]*$|^-[^-mFcCtuS\s]*n/.test(flag))) return "verify";
		for (const [i, word] of rest.entries()) {
			const [named, set] = /^core\.hookspath(?:=(.*))?$/is.exec(word) ?? [];
			if (named === undefined) continue;
			if (rest.slice(0, i).some((before) => /^(--unset(-all)?|unset)$/.test(before))) return "hook";
			const value = set ?? (rest[i + 1]?.startsWith("-") ? undefined : rest[i + 1]);
			if (value !== undefined && value !== HOOKS) return "hook";
		}
	}
	return undefined;
}

/** Whether a command runs a tool through a package manager that can fetch it: `npx`, `pnpm dlx`. */
function fetches([first = "", second = ""]: string[], manager: GameSettings["packageManager"]): boolean {
	const name = base(first);
	return (
		name === "npx" ||
		name === "bunx" ||
		(name === "npm" && manager !== "npm" && (second === "exec" || second === "x")) ||
		((name === "pnpm" || name === "yarn") && second === "dlx") ||
		(name === "bun" && second === "x")
	);
}

const quoted = (word: string) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);

/** What to run instead of `npx <tool>`. */
function byName(words: string[]): string {
	const [first = "", second = ""] = words;
	const runner = /^(npx|bunx)$/.test(base(first)) ? base(first) : `${base(first)} ${second}`;
	// The package a flag names is only where the tool comes from.
	const own = words.filter((word, i) => !/^(-p|--package)$/.test(word) && !/^(-p|--package)$/.test(words[i - 1] ?? ""));
	const tool = own.slice(pastFlags(own, runner.includes(" ") ? 2 : 1));
	const why = `\`${runner}\` can fetch another version of a tool than this project pins`;
	if (/^create-baseplate(@|$)/.test(tool[0] ?? ""))
		return `${why}. For a newer create-baseplate: \`mise run upgrade\`.`;
	// A plain name is a tool; `pkg@1.2.3` and `@scope/pkg` are packages to fetch.
	const run = /^[\w.-]+$/.test(tool[0] ?? "") ? tool.map(quoted).join(" ") : "<tool>";
	return `${why}. Run it by its name: \`mise x -- ${run}\`.`;
}

function checkCommand(
	{ everywhere, here }: { everywhere: Placed[]; here: Placed[] },
	root: string,
	settings: GameSettings,
): string | undefined {
	if (publishes(everywhere)) {
		return settings.managed === "full"
			? "Publishing replaces the game players join. Only a person publishes, with `mise run publish` or a tag (see `mise run doc publishing`): tell the user it's ready."
			: "Publishing replaces the game players join. Only a person publishes, from Studio: tell the user it's ready.";
	}
	if (everywhere.some(showsSecret)) return SECRET;
	if (killsByName(everywhere)) return KILLS_BY_NAME;
	if (!settings.template && everywhere.some((one) => writesTooling(one, root))) {
		return ".baseplate/ is Baseplate's: its tooling, which `mise run upgrade` replaces whole, and its records. Leave it as it is; to change what the check does, ask the user.";
	}
	// The rest is about this project, not another one the agent works in.
	const commands = here.map(({ words }) => words);
	const acting = commands.filter(([first = ""]) => !SHOWS.has(base(first)));
	const skipped = skipsGitHook(here);
	if (skipped === "verify") {
		return "The commit hook runs the check on what you commit, and the push hook on what you push: leave out --no-verify, and fix what they report.";
	}
	if (runsScript(everywhere, "baseline.ts") || acting.some((words) => words.includes("--baseline"))) {
		return ".baseplate/tooling/scripts/baseline.ts makes the check let through what fails now, which is the user's call: fix what the check reports, or ask the user.";
	}
	if (runsScript(everywhere, "with-env.ts")) {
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
		return "`.baseplate/project.json` records what the user chose, including the check's steps they turn off: only the user changes it.";
	}
	const manager = settings.packageManager;
	const others = ["pnpm", "npm", "yarn", "bun"].filter((name) => name !== manager);
	if (
		commands.some(
			(words) =>
				others.includes(base(words[0] ?? "")) &&
				/^(i|install|add|ci|remove|rm|uninstall|update|up)$/.test(words[pastFlags(words, 1)] ?? ""),
		)
	) {
		return TYPESCRIPT
			? manager === "pnpm"
				? "This project's packages are pnpm's: `pnpm add <package>` (or `pnpm add -D`), `pnpm install --frozen-lockfile`."
				: `This project's packages are ${manager}'s: add one with \`${ADD[manager]} <package>\`; \`mise run install\` installs them.`
			: `The game's Roblox packages are Wally's: add them to wally.toml and run \`mise run install\`. The Node tools the check runs are Baseplate's, in .baseplate/tooling: \`mise run upgrade\` updates them.`;
	}
	if (TYPESCRIPT && settings.compiler !== "rbxtsc" && commands.some(([first = ""]) => base(first) === "rbxtsc"))
		return "This game compiles with Sloptor, not rbxtsc: `mise run compile`.";
	const runner = here
		.map(({ command: { words } }) => commandWords(words, false))
		.find((words) => fetches(words, manager));
	if (runner !== undefined) return byName(runner);
	if (
		acting.some((words) =>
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
	return undefined;
}

// Tools that only read: generated files are fine to read, `.env` isn't. Names across the tools:
// Read, Grep and Glob (Claude Code, Cursor), view (Copilot), read_file (Gemini CLI).
const READS = /read|grep|glob|search|list|^ls$|view|fetch/i;
// Roblox Studio's MCP server reaches the live game. Each agent tool names its tools its own way
// (mcp__Roblox_Studio__execute_luau, Roblox_Studio-execute_luau, execute_luau): the tool is the end.
const STUDIO_TOOL = /(?:^|[_\-:/.])(open_cloud_invoke|execute_luau|multi_edit|create_skill|edit_skill)$/;
const WRITES_CODE_IN_JSON =
	/\.Source\s*=(?!=)|Instance\.new\(\s*\\?["'](Script|LocalScript|ModuleScript)\\?["']|UpdateSourceAsync/;
const CODE_IN_FILES =
	"The game's code is Luau files in `src/` (and `projects/`, in a multi-place game), which Rojo serves to Studio: edit the files, not scripts in Studio, where the next sync overwrites the edit and the check never sees it. Build instances (parts, models, lighting) in Studio; write code on disk.";
const LIVE_LUAU =
	/DataStoreService|MemoryStoreService|MessagingService|GetSecret|RequestAsync|PostAsync|HttpService\W[\s\S]*GetAsync/;
const UPLOADS = /\bCreate(Asset|AssetVersion|PlatformContent)Async\b/;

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
	if (UPLOADS.test(JSON.stringify(input))) {
		return "This uploads to the user's Roblox account, for good and through moderation, so the user does it. To see a 3D model in Studio without an upload: `mise run render --model <file> --studio`.";
	}
	if (LIVE_LUAU.test(JSON.stringify(input))) {
		return "Run in Studio, this Luau reaches the published game's real player data or the internet. Test data code in a spec (`mise run test`), or ask the user to run it.";
	}
	return undefined;
}

const CONFIG_FILE = /^(eslint\.config\.[cm]?[jt]s|selene\.toml|biome\.jsonc?|\.?stylua\.toml)$/;
const CONFIG_REASON =
	"is a tool's config, and the check leaves that tool out without it: edit it, but don't delete or move it. Only the user changes which tools the game uses.";
const removesFiles = /^(rm|mv|unlink|del|erase|rmdir|Remove-Item|Move-Item|ri|mi)$/i;

function configRemoved(commands: Placed[], root: string): string | undefined {
	for (const { words, at } of commands) {
		const [first = "", ...rest] = base(words[0] ?? "") === "git" ? gitCommand(words).args : words;
		if (!removesFiles.test(base(first))) continue;
		for (const token of rest) {
			if (token.startsWith("-") || token === "") continue;
			const named = at(token);
			if (named === undefined || realPath(path.dirname(named)) !== root) continue;
			const file = fs.globSync(path.basename(named), { cwd: root }).find((one) => CONFIG_FILE.test(one));
			if (file !== undefined) return file;
		}
	}
	return undefined;
}

const replaced = (text: string, old: string, now: string, all = false) =>
	old === "" || !text.includes(old) ? text : all ? text.replaceAll(old, () => now) : text.replace(old, () => now);

/** `text` after a Codex patch's changes to the files `picked` by their name in it. */
function patchedText(text: string, patch: string, picked: (name: string) => boolean): string {
	const hunks: { added: boolean; old: string[]; now: string[] }[] = [];
	let within = false;
	for (const line of patch.split("\n")) {
		if (line.startsWith("*** ")) {
			const name = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/.exec(line)?.[1];
			within = name !== undefined && picked(name.trim());
		}
		if (line.startsWith("*** ") || line.startsWith("@@"))
			hunks.push({ added: within && line.startsWith("*** Add"), old: [], now: [] });
		else if (within && /^[-+ ]/.test(line)) {
			if (!line.startsWith("+")) hunks.at(-1)?.old.push(line.slice(1));
			if (!line.startsWith("-")) hunks.at(-1)?.now.push(line.slice(1));
		}
	}
	return hunks.reduce(
		(before, { added, old, now }) =>
			// Adding a file that is there overwrites it.
			added ? now.join("\n") : replaced(before, old.join("\n"), now.join("\n")),
		text,
	);
}

/** The files a Codex patch deletes, and those it moves (the line `*** Move to:` follows its `*** Update File:`). */
const goneIn = (patch: string) =>
	[...patch.matchAll(/^\*\*\* Delete File: (.+)$|^\*\*\* Update File: (.+)\n\*\*\* Move to:/gm)].map(
		([, deleted, moved = ""]) => (deleted ?? moved).trim(),
	);

/** What `file` holds, and what it would hold after the edit. */
function editOf(payload: Payload, file: string, names: (name: string) => boolean): { before: string; after: string } {
	let before = "";
	try {
		before = fs.readFileSync(file, "utf8");
	} catch {}
	const patch = patchOf(payload);
	if (patch !== undefined) return { before, after: patchedText(before, patch, names) };
	const input = toolInput(payload);
	const content = input.content ?? input.file_text;
	if (typeof content === "string") return { before, after: content };
	const edits = (Array.isArray(input.edits) ? input.edits : [input]) as Record<string, unknown>[];
	const after = edits.reduce((text, edit) => {
		const now = edit.new_string ?? edit.new_str;
		const old = String(edit.old_string ?? edit.old_str ?? "");
		if (typeof now !== "string") return text;
		// Copilot's insert, after a line.
		if (typeof edit.insert_line === "number") return text.split("\n").toSpliced(edit.insert_line, 0, now).join("\n");
		return replaced(text, old, now, edit.replace_all === true);
	}, before);
	return { before, after };
}

function rulesReason({ before, after }: { before: string; after: string }): string | undefined {
	const stepsOff = checkOffAdded(before, after);
	if (stepsOff.length > 0) {
		return `Turning off the check's step ${stepsOff.map((step) => `\`${step}\``).join(", ")} is the user's call: fix what it reports, or ask the user whether this project should skip it (\`check.off\` in .baseplate/project.json). Taking a step out of that list, to turn it back on, is fine.`;
	}
	const raised = checkKnownRaised(before, after);
	if (raised.length > 0) {
		return `Recording more problems for the check to let through (${raised.join(", ")}) is the user's call: fix what it reports, or ask the user (\`check.known\` in .baseplate/project.json). Lowering a count or removing an entry, once problems are fixed, is fine.`;
	}
	return undefined;
}

const kitToolReason = (name: string, built: string) =>
	`${name} is a tool Baseplate's tooling runs, at ${built}, the version it was built for, and may not work with another: leave its pin. ${KIT_TOOLS_MOVE}, which is the user's call.`;

function kitToolsReason(edit: { before: string; after: string }, kitTools: Record<string, string>): string | undefined {
	const before = miseVersions(edit.before);
	const after = miseVersions(edit.after);
	const moved = Object.entries(kitTools).find(([name, built]) => {
		const pinned = after.get(name);
		return pinned !== undefined && pinned !== before.get(name) && pinned !== built;
	});
	return moved === undefined ? undefined : kitToolReason(...moved);
}

function kitToolNamed(word: string, kitTools: Record<string, string>): { name: string; version?: string } | undefined {
	const [tool = "", version] = word.toLowerCase().split("@");
	const name = Object.keys(kitTools).find((one) => {
		const repo = one.toLowerCase().replace(/^[\w-]+:/, "");
		return tool === one.toLowerCase() || tool === repo || tool.endsWith(`:${repo}`) || tool === repo.split("/").at(-1);
	});
	return name === undefined ? undefined : { name, ...(version === undefined ? {} : { version }) };
}

function kitToolsCommandReason(commands: Placed[], kitTools: Record<string, string>): string | undefined {
	for (const {
		words: [first = "", verb = "", ...words],
	} of commands) {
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
	project: string,
	session: string,
	settings: GameSettings = gameSettings(project),
): string | undefined {
	// Links followed, so that a file named through one is found in the project too.
	const root = realPath(project);
	const start = realPath(session);
	const tool = toolOf(payload) ?? "";
	const input = toolInput(payload);

	const studioTool = STUDIO_TOOL.exec(tool)?.[1];
	if (studioTool !== undefined) return checkStudioTool(studioTool, tool, input);
	// Its `command` is the MCP server's launch command, not something the agent runs.
	if (payload.hook_event_name === "beforeMCPExecution") return undefined;

	const files = namedFiles(payload);
	const patch = patchOf(payload);
	const command = commandOf(payload);
	// Cursor's and Gemini CLI's names for the folder a command starts in.
	const folder = input.working_directory ?? input.dir_path;
	const from = typeof folder === "string" ? realPath(path.resolve(start, folder)) : start;
	const everywhere = command === undefined ? [] : placed(command, from);
	const here = everywhere.filter(({ cwd }) => {
		const relative = path.relative(root, realPath(cwd));
		return !/^\.\.([/\\]|$)/.test(relative) && !path.isAbsolute(relative);
	});

	const reads =
		payload.hook_event_name === "beforeReadFile" ||
		READS.test(tool) ||
		(/editor/.test(tool) && input.command === "view");
	const removes = !reads && /delete|remove|move|rename/i.test(tool);
	const gone = patch === undefined ? (removes ? files : []) : goneIn(patch);
	const config =
		configRemoved(everywhere, root) ??
		gone
			.map((file) => realPath(path.resolve(start, file)))
			.filter((file) => path.dirname(file) === root && fs.existsSync(file))
			.map((file) => path.basename(file))
			.find((file) => CONFIG_FILE.test(file));
	if (config !== undefined) return `${config} ${CONFIG_REASON}`;
	if (reads) return files.some(isSecretFile) ? SECRET : undefined;

	/** The edit of one of the project's files, when the call makes one. */
	const edited = (name: string) => {
		const file = path.join(root, name);
		const names = (named: string) => path.resolve(start, named).toLowerCase() === file.toLowerCase();
		return files.some(names) ? editOf(payload, file, names) : undefined;
	};
	const record = edited(RECORD_FILE);
	const turnedOff = record === undefined ? undefined : rulesReason(record);
	if (turnedOff !== undefined) return turnedOff;
	if (!settings.template) {
		const isGone = (name: string) =>
			gone.some((file) => path.resolve(start, file).toLowerCase() === path.join(root, name).toLowerCase());
		const hooks = hookEditReason(root, edited, isGone) ?? hookCommandReason(everywhere, root);
		if (hooks !== undefined) return hooks;
	}
	const kitTools = kitToolsOf(root);
	if (kitTools !== undefined) {
		const mise = edited("mise.toml");
		const reason =
			(mise === undefined ? undefined : kitToolsReason(mise, kitTools)) ?? kitToolsCommandReason(here, kitTools);
		if (reason !== undefined) return reason;
	}
	for (const file of files) {
		const relative = path
			.relative(root, realPath(path.resolve(start, file)))
			.split(path.sep)
			.join("/");
		const fix = generatedFiles(settings).find(([pattern]) => pattern.test(relative))?.[1];
		if (fix !== undefined) return `${relative} is generated, so edits to it are overwritten; ${fix}.`;
	}
	return checkCommand({ everywhere, here }, root, settings);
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

if (import.meta.main) {
	const payload = readPayload();
	const start = startOf(payload);
	const root = projectRoot(start) ?? start;
	const reason = guardReason(payload, root, start);
	if (reason === undefined && isShell(payload))
		stampShell(root, gameSettings(root).template ? undefined : JSON.stringify(hookFiles(root)));
	const output = guardOutput(formatArg(process.argv[2]), reason);
	if (output !== undefined) console.log(JSON.stringify(output));
}
