// Baseplate's hooks are only as good as the files that start them, which an agent could change to get past
// a hook. Turning a hook off is the user's call, so the guard refuses it; what a command does in a way that
// can't be read from its text, the edit hook tells from the files before and after.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { realPath } from "./project.ts";
import { base, commandsIn, commandWords, gitCommand, type Placed } from "./shell-words.ts";
import { writtenBy } from "./tooling-writes.ts";

/** What starts every hook. Beside them are files a game may change: cloud-setup.sh, its own hooks, Git LFS's. */
export const STARTERS = [
	".agents/hooks/run",
	".agents/hooks/run.cmd",
	".agents/hooks/run-windows.ps1",
	".githooks/pre-commit",
	".githooks/pre-push",
	".githooks/find-mise",
];

/** Where the agent tools read which hooks to run, or that they shouldn't. */
export const HOOK_SETTINGS = [
	".claude/settings.json",
	".claude/settings.local.json",
	".codex/hooks.json",
	".codex/config.toml",
	".cursor/hooks.json",
	".gemini/settings.json",
	".github/hooks/checks.json",
	".github/copilot/settings.json",
	".github/copilot/settings.local.json",
];

const TOOLING = ".baseplate/tooling";
const RECORDS = [".baseplate/agent-files.json", ".baseplate/project.json"];
const OWN_HOOK = /(?:\.agents\/hooks\/run"?|\bmise run hook) ([\w-]+)\.ts\b/;
const USERS_CALL = "which is the user's call: leave it, and ask the user, who can change it.";

function readText(root: string, file: string): string | undefined {
	try {
		return fs.readFileSync(path.join(root, file), "utf8");
	} catch {
		return undefined;
	}
}

/** An upgrade or git left a merge of this file to finish, which is the agent's to do. */
const isMerging = (root: string, file: string) =>
	fs.existsSync(path.join(root, `${file}.baseplate-new`)) || /^<{7} /m.test(readText(root, file) ?? "");

/** A project may have kept a git hook of its own, or Git LFS's, which doesn't start Baseplate's. */
const startsHooks = (file: string, text: string) => !file.startsWith(".githooks/pre-") || text.includes(TOOLING);

function isStarter(root: string, file: string): boolean {
	const text = readText(root, file);
	return text !== undefined && startsHooks(file, text) && !isMerging(root, file);
}

interface Wired {
	/** Where it runs and what it runs, such as `PreToolUse sh .agents/hooks/run guard.ts claude`. */
	hook: string;
	script: string;
	/** The tools it runs for; none is all. */
	tools: string[];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function toolsOf(matcher: unknown): string[] {
	return typeof matcher !== "string" || /^(\.?\*)?$/.test(matcher)
		? []
		: matcher.split(/[|()^$]+/).filter((tool) => tool !== "");
}

/** Baseplate's hooks that these settings run, and the switches in them that turn hooks off. */
export function hooksIn(text: string): { wired: Wired[]; off: string[] } {
	let settings: unknown;
	try {
		settings = JSON.parse(text);
	} catch {
		const off = [
			...(/"(disableAllHooks)"\s*:\s*true/.exec(text)?.slice(1) ?? []),
			// Codex's config.toml: `hooks = false` under `[features]`, by its old name too.
			...(/^[^#\n]*?\b((?:codex_)?hooks)\s*=\s*false/m.exec(text)?.slice(1) ?? []),
		];
		return { wired: [], off };
	}
	const wired: Wired[] = [];
	const names = new Set<unknown>();
	const visit = (value: unknown, event: string, tools: string[]) => {
		if (Array.isArray(value)) for (const one of value) visit(one, event, tools);
		if (!isObject(value)) return;
		const own = "matcher" in value ? toolsOf(value.matcher) : tools;
		for (const one of Object.values(value)) {
			const script = typeof one === "string" ? OWN_HOOK.exec(one)?.[1] : undefined;
			if (script !== undefined) {
				wired.push({ hook: `${event} ${String(one).replaceAll('"', "")}`, script, tools: own });
				names.add(value.name);
			} else visit(one, event, own);
		}
	};
	const off: string[] = [];
	if (isObject(settings)) {
		for (const [event, hooks] of Object.entries(isObject(settings.hooks) ? settings.hooks : {}))
			visit(hooks, event, []);
		if (settings.disableAllHooks === true) off.push("disableAllHooks");
		// Gemini CLI's.
		const config = isObject(settings.hooksConfig) ? settings.hooksConfig : {};
		if (config.enabled === false) off.push("hooksConfig.enabled");
		const disabled: unknown[] = Array.isArray(config.disabled) ? config.disabled : [];
		const own = disabled.filter((name) => names.has(name) || OWN_HOOK.test(String(name)));
		off.push(...own.map((name) => `hooksConfig.disabled: ${String(name)}`));
	}
	return { wired, off };
}

type Hooks = ReturnType<typeof hooksIn>;

/** Which of Baseplate's hooks a change of settings turns off, and with what. */
export function turnedOff(before: Hooks, after: Hooks): string[] {
	const lost = before.wired.filter(({ hook, tools }) => {
		const left = after.wired.filter((one) => one.hook === hook);
		if (left.length === 0) return true;
		if (left.some((one) => one.tools.length === 0)) return false;
		const covered = new Set(left.flatMap((one) => one.tools));
		return tools.length === 0 || tools.some((tool) => !covered.has(tool));
	});
	const off = after.off.filter((one) => !before.off.includes(one));
	return [...new Set([...lost.map(({ script }) => `${script}.ts`), ...off])];
}

function settingsReason(file: string, before: string, after: string): string | undefined {
	const was = hooksIn(before);
	let is = hooksIn(after);
	// Settings with comments, or halfway through a few edits: a hook whose command is still there is kept.
	if (is.wired.length === 0 && !isJson(after))
		is = { ...is, wired: was.wired.filter(({ script }) => after.includes(`${script}.ts`)) };
	const changed = turnedOff(was, is);
	return changed.length === 0
		? undefined
		: `This edit of ${file} turns off Baseplate's hooks, or some of what they run for (${changed.join(", ")}), ${USERS_CALL} Adding hooks, permissions and other settings is fine.`;
}

function isJson(text: string): boolean {
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}

const starterReason = (file: string) =>
	`${file} starts Baseplate's hooks, and changing it can turn them off, ${USERS_CALL}`;

/** Why an agent's edit tool may not make this edit: `edited` gives a file's text before and after, when it is one it edits. */
export function hookEditReason(
	root: string,
	edited: (file: string) => { before: string; after: string } | undefined,
	gone: (file: string) => boolean,
): string | undefined {
	const starter = STARTERS.find((file) => edited(file) !== undefined && isStarter(root, file));
	if (starter !== undefined) return starterReason(starter);
	for (const file of HOOK_SETTINGS) {
		const edit = edited(file);
		if (edit === undefined || isMerging(root, file)) continue;
		const reason = settingsReason(file, edit.before, gone(file) ? "" : edit.after);
		if (reason !== undefined) return reason;
	}
	return undefined;
}

const forces = (words: string[]) => words.some((word) => /^(--force|-[a-z]*f[a-z]*)$/.test(word));

const takesExecutable = (mode: string) => /^[ugoa]*-[rwst]*x/.test(mode) || /^0?[0-7]*[0246][0-7]{2}$/.test(mode);

/** Why an agent may not run this command: it writes a file that starts the hooks, or deletes one that lists them. */
export function hookCommandReason(commands: Placed[], root: string): string | undefined {
	for (const placed of commands) {
		const { words, at } = placed;
		/** The first of these files that a word names, itself or, for what removes it, by a folder it is in. */
		const named = (word: string, files: string[], folders = false) => {
			const full = at(word);
			// Where a variable leads is unknown, and may be a copy elsewhere; the edit hook sees what it was.
			if (full === undefined) return undefined;
			const within = path.relative(root, realPath(full)).split(path.sep).join("/").toLowerCase();
			const names = /[*?[]/.test(within) && !within.startsWith("..") ? globbed(within, root) : [within];
			return files.find((file) =>
				names.some((name) => name === file || (folders && name !== "" && file.startsWith(`${name}/`))),
			);
		};
		const lfs =
			base(words[0] ?? "") === "git" ? gitCommand(words).args : words.slice(0, 1).map(base).concat(words.slice(1));
		if (/^(git-)?lfs$/.test(lfs[0] ?? "") && /^(install|update)$/.test(lfs[1] ?? "") && forces(lfs)) {
			const here = path.relative(root, realPath(at(".") ?? "/"));
			if (!here.startsWith("..") && !path.isAbsolute(here) && isStarter(root, ".githooks/pre-push"))
				return `.githooks/pre-push runs Git LFS's hook already, and --force would replace it: leave that out. Git LFS works as it is.`;
		}
		const by = writtenBy(placed);
		const written = [...by.written, ...by.inFolder];
		// `git rm --cached` leaves the files.
		const removed = words.includes("--cached") ? [] : by.removed;
		const folders = placed.command.searched !== true;
		if (base(words[0] ?? "") === "chmod" && words.slice(1).some(takesExecutable)) written.push(...words.slice(1));
		const starters = STARTERS.filter((file) => isStarter(root, file));
		const starter =
			written.map((word) => named(word, starters)).find((file) => file !== undefined) ??
			removed.map((word) => named(word, starters, folders)).find((file) => file !== undefined);
		if (starter !== undefined) return starterReason(starter);
		const listing = HOOK_SETTINGS.filter(
			(file) => !isMerging(root, file) && hooksIn(readText(root, file) ?? "").wired.length > 0,
		);
		const settings = removed.map((word) => named(word, listing, folders)).find((file) => file !== undefined);
		if (settings !== undefined)
			return `${settings} is where Baseplate's hooks are set, so without it they are off, ${USERS_CALL}`;
	}
	return undefined;
}

/** What a glob reaches: a shell's `*` leaves out names that start with a dot. */
const globbed = (glob: string, root: string) =>
	fs
		.globSync(glob, { cwd: root })
		.map((file) => file.split(path.sep).join("/"))
		.filter((file) => glob.startsWith(".") || !file.startsWith("."));

/** What the hooks' files hold, to compare around a command. */
export interface HookFiles {
	/** Baseplate's records, which every sync writes that changes the rest. */
	records: string;
	files: Record<string, string>;
	settings: Record<string, Hooks>;
}

const hash = (text: string | Buffer) => createHash("sha1").update(text).digest("base64");

const EXECUTABLE = " executable";

export function hookFiles(root: string): HookFiles {
	const files: Record<string, string> = {};
	for (const file of STARTERS) {
		if (!isStarter(root, file)) continue;
		const executable = (fs.statSync(path.join(root, file)).mode & 0o100) !== 0;
		files[file] = hash(readText(root, file) ?? "") + (executable ? EXECUTABLE : "");
	}
	const walk = (dir: string) => {
		for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
			const file = `${dir}/${entry.name}`;
			if (entry.isDirectory() && entry.name !== "node_modules") walk(file);
			else if (entry.isFile()) files[file] = hash(fs.readFileSync(path.join(root, file)));
		}
	};
	try {
		walk(TOOLING);
	} catch {}
	const settings = HOOK_SETTINGS.filter((file) => !isMerging(root, file)).map((file) => [
		file,
		hooksIn(readText(root, file) ?? ""),
	]);
	return {
		records: hash(RECORDS.map((file) => readText(root, file) ?? "").join("\0")),
		files,
		settings: Object.fromEntries(settings),
	};
}

/** Whether a command brings in Baseplate's files itself. */
const updates = (command: string) =>
	commandsIn(command).some(({ words }) => {
		const [first = "", ...rest] = commandWords(words, false);
		return (
			[first, ...rest].some((word) => /^create-baseplate(@|$)/.test(word)) ||
			(base(first) === "mise" && rest.some((word) => /^(upgrade|install)$/.test(word)))
		);
	});

/** What to tell the agent when these files changed while its command ran. */
export function hookChangesNote(before: HookFiles, after: HookFiles, command: string): string[] {
	if (before.records !== after.records || updates(command)) return [];
	const files = Object.entries(before.files)
		.filter(([file, held]) => after.files[file] !== held && after.files[file] !== held + EXECUTABLE)
		.map(([file]) => file);
	const settings = Object.entries(before.settings).flatMap(([file, hooks]) => {
		const is = after.settings[file];
		const off = is === undefined ? [] : turnedOff(hooks, is);
		return off.length === 0 ? [] : [`${file} (turned off: ${off.join(", ")})`];
	});
	const changed = [...files, ...settings];
	if (changed.length === 0) return [];
	const shown = changed.length > 5 ? [...changed.slice(0, 5), `${changed.length - 5} more`] : changed;
	return [
		`Changed while your command ran: ${shown.join(", ")}. These are Baseplate's hooks and tooling, and changing them is the user's call. If your command did it, undo that now (\`git diff\` shows it, for files in git), and ask the user if you think it's needed. If it didn't, leave them and tell the user.`,
	];
}
