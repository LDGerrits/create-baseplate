import os from "node:os";
import path from "node:path";

/** One command of a shell line, its words with the quotes taken off. */
export interface ShellCommand {
	/** `$(...)` and backticks inside a word read as `$()`; the commands in them are listed on their own. */
	words: string[];
	/** The files its output goes to and its input comes from, by redirection. */
	writes: string[];
	reads: string[];
	/** The text a here-document, a here-string or a pipe from `echo` or `cat` feeds it. */
	input?: string;
	/** The command its output is piped to. */
	pipe?: ShellCommand;
	/** How many subshells it is in. */
	depth: number;
	/** Its files come from a search (`find`, `xargs`), which may reach only some of what the folders among them hold. */
	searched?: boolean;
	/** It runs in `$(...)` or backticks, so its output becomes words of another command. */
	captured: boolean;
}

const RUNTIMES = new Set(["node", "nodejs", "bun", "deno", "tsx", "ts-node"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "fish", "pwsh", "powershell", "cmd"]);
/** What runs code of its own, handed over as an argument or on stdin. */
const INTERPRETERS =
	/^(python[\d.]*|ruby|perl|php|lua|luajit|lune|[gmn]?awk|osascript|node|nodejs|bun|deno|tsx|ts-node)$/;
const KEYWORDS = new Set(["if", "then", "elif", "else", "while", "until", "do", "!", "{"]);
// What runs the command after it, with its flags that take the next word as their value.
const WRAPPERS: Record<string, string[]> = {
	sudo: ["-u", "-g", "-h", "-p", "-C"],
	env: ["-u", "-C", "-S"],
	time: ["-f", "-o"],
	nohup: [],
	exec: ["-a"],
	command: [],
	builtin: [],
	nice: ["-n"],
	stdbuf: ["-i", "-o", "-e"],
	timeout: ["-k", "-s"],
	gtimeout: ["-k", "-s"],
	xargs: ["-I", "-n", "-P", "-L", "-d", "-s", "-E", "-a"],
};

export const base = (word: string) =>
	word
		.split(/[\\/]/)
		.at(-1)
		?.replace(/\.(exe|cmd)$/i, "") ?? word;

/** Reads a `$(...)` or backticks at `i`, and returns where it ends; undefined when there is none. */
function substitution(text: string, i: number, depth: number, found: ShellCommand[]): number | undefined {
	if (text.startsWith("$((", i)) {
		const end = text.indexOf("))", i);
		return end === -1 ? undefined : end + 2;
	}
	if (text.startsWith("$(", i)) return read(text, i + 2, { nested: true, captured: true, depth: depth + 1 }, found);
	// In PowerShell a backtick escapes the next character, and at the end of a line continues it.
	if (text[i] !== "`" || /[\r\n]/.test(text[i + 1] ?? "\n")) return undefined;
	let end = i + 1;
	while (end < text.length && text[end] !== "`") end += text[end] === "\\" ? 2 : 1;
	if (end >= text.length) return undefined;
	const inner = text.slice(i + 1, end).replace(/\\([`$\\])/g, "$1");
	read(inner, 0, { nested: false, captured: true, depth: depth + 1 }, found);
	return end + 1;
}

/** Reads commands from `start` to the end, or to the `)` that closes them when `nested`, and returns where it stopped. */
function read(
	text: string,
	start: number,
	{ nested, captured, depth }: { nested: boolean; captured: boolean; depth: number },
	found: ShellCommand[],
): number {
	let i = start;
	let parens = 0;
	const blank = (): ShellCommand => ({ words: [], writes: [], reads: [], depth: depth + parens, captured });
	let command = blank();
	let word: string | undefined;
	let into: "words" | "writes" | "reads" | "input" = "words";
	let piper: ShellCommand | undefined;
	const hereDocs: { command: ShellCommand; end: string; tabs: boolean; expands: boolean }[] = [];
	const add = (more: string) => {
		word = (word ?? "") + more;
	};
	const endWord = () => {
		if (word === undefined) return;
		if (into === "input") command.input = word;
		else command[into].push(word);
		word = undefined;
		into = "words";
	};
	const endCommand = (pipes = false) => {
		endWord();
		if (command.words.length + command.writes.length + command.reads.length > 0) {
			if (piper !== undefined) piper.pipe = command;
			found.push(command);
			piper = pipes ? command : undefined;
		}
		command = blank();
	};
	const substituted = () => {
		const before = found.length;
		const end = substitution(text, i, depth + parens, found);
		if (end === undefined) return false;
		const [only, more] = found.slice(before);
		// `"$(cat <<'EOF' ... EOF)"` is the here-document's text.
		add((more === undefined && only?.words.join() === "cat" ? only.input : undefined) ?? "$()");
		i = end;
		return true;
	};
	const redirect = (to: "writes" | "reads") => {
		// A file descriptor's number, or PowerShell's `*`, belongs to the redirection.
		if (/^[\d*]$/.test(word ?? "")) word = undefined;
		endWord();
		into = to;
	};
	const readHereDocs = () => {
		for (const { command: fed, end, tabs, expands } of hereDocs.splice(0)) {
			let body = "";
			while (i < text.length) {
				const eol = text.indexOf("\n", i);
				const line = text.slice(i, eol === -1 ? undefined : eol).replace(/\r$/, "");
				i = eol === -1 ? text.length : eol + 1;
				if ((tabs ? line.replace(/^\t+/, "") : line) === end) break;
				body += `${line}\n`;
			}
			fed.input = body;
			for (let at = 0; expands && at < body.length; ) {
				at = body[at] === "\\" ? at + 2 : (substitution(body, at, depth + parens, found) ?? at + 1);
			}
		}
	};
	while (i < text.length) {
		const char = text[i] ?? "";
		const next = text[i + 1] ?? "";
		const hereString = word === undefined ? /^@(['"])\r?\n/.exec(text.slice(i, i + 4)) : null;
		if (hereString !== null) {
			// PowerShell's here-string: `@'` to a `'@` at the start of a line.
			const end = text.indexOf(`\n${hereString[1]}@`, i);
			add(text.slice(i + 2, end === -1 ? undefined : end));
			i = end === -1 ? text.length : end + 3;
		} else if (char === "'") {
			const end = text.indexOf("'", i + 1);
			add(text.slice(i + 1, end === -1 ? undefined : end));
			i = end === -1 ? text.length : end + 1;
		} else if (char === "$" && next === "'") {
			for (i += 2, add(""); i < text.length && text[i] !== "'"; i++)
				add((text[i] === "\\" ? text[++i] : text[i]) ?? "");
			i++;
		} else if (char === '"') {
			for (i++, add(""); i < text.length && text[i] !== '"'; ) {
				if (text[i] === "\\" && /["\\$`\n]/.test(text[i + 1] ?? "")) {
					add(text[i + 1] === "\n" ? "" : (text[i + 1] ?? ""));
					i += 2;
				} else if (!substituted()) add(text[i++] ?? "");
			}
			i++;
		} else if (/^[\\`]\r?\n/.test(text.slice(i, i + 3))) {
			i = text.indexOf("\n", i) + 1;
		} else if (char === "\\" && next !== "") {
			// Before a letter or a dot it is a Windows path's separator, or `\rm`, which skips an alias.
			add(/[\w.]/.test(next) ? `/${next}` : next);
			i += 2;
		} else if ((char === "$" || char === "`") && substituted()) {
			// The commands in it are listed, and its place is in the word.
		} else if (char === "#" && word === undefined) {
			while (i < text.length && text[i] !== "\n") i++;
		} else if (char === "\n") {
			endCommand();
			i++;
			readHereDocs();
		} else if (/\s/.test(char)) {
			endWord();
			i++;
		} else if ((char === "<" || char === ">") && next === "(") {
			i = read(text, i + 2, { nested: true, captured: false, depth: depth + parens + 1 }, found);
			add("$()");
		} else if (text.startsWith("<<<", i)) {
			endWord();
			into = "input";
			i += 3;
		} else if (text.startsWith("<<", i)) {
			endWord();
			const [all = "", dash = "", quote = "", end = ""] =
				/^<<(-?)[ \t]*(\\|['"]?)([^\s'"<>|&;()]*)['"]?/.exec(text.slice(i)) ?? [];
			hereDocs.push({ command, end, tabs: dash !== "", expands: quote === "" });
			i += Math.max(all.length, 2);
		} else if (char === "<") {
			redirect("reads");
			i++;
		} else if (char === ">" || (char === "&" && next === ">")) {
			redirect("writes");
			const [all = ""] = /^&?>+\|?/.exec(text.slice(i)) ?? [];
			i += all.length;
			const copied = /^&(\d|-)?/.exec(text.slice(i));
			if (copied !== null) {
				i += copied[0].length;
				if (copied[1] !== undefined) into = "words";
			}
		} else if (char === "|") {
			endCommand(next !== "|");
			i += next === "|" || next === "&" ? 2 : 1;
		} else if (char === ";" || char === "&") {
			endCommand();
			i++;
		} else if (char === "(") {
			endCommand();
			parens++;
			command = blank();
			i++;
		} else if (char === ")") {
			endCommand();
			i++;
			if (parens === 0 && nested) return i;
			parens = Math.max(0, parens - 1);
			command = blank();
		} else {
			add(char);
			i++;
		}
	}
	endCommand();
	return i;
}

/** The commands of a shell line, those in `$(...)`, backticks and here-documents that expand them included. */
export function commandsOf(line: string): ShellCommand[] {
	const found: ShellCommand[] = [];
	read(line, 0, { nested: false, captured: false, depth: 0 }, found);
	return found;
}

/** The command's own words, past what only runs it: a keyword, variables set before it, `sudo`, `mise x --`, `pnpm exec`. */
export function commandWords(words: string[], runners = true): string[] {
	let i = 0;
	while (i < words.length) {
		const word = words[i] ?? "";
		const name = base(word);
		const wrapper = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined;
		if (/^[A-Za-z_]\w*=/.test(word) || KEYWORDS.has(word)) i++;
		// `command -v npx` only says where it is.
		else if (name === "command" && /^-[vV]$/.test(words[i + 1] ?? "")) break;
		else if (wrapper !== undefined) {
			i++;
			while ((words[i] ?? "").startsWith("-") || /^[A-Za-z_]\w*=/.test(words[i] ?? "")) {
				i += wrapper.includes(words[i] ?? "") ? 2 : 1;
			}
			if (name.endsWith("timeout")) i++;
		} else if (name === "mise" && ["x", "exec"].includes(words[i + 1] ?? "")) {
			const dash = words.indexOf("--", i);
			i = dash === -1 ? words.length : dash + 1;
		} else if (
			runners &&
			["pnpm", "npm", "yarn", "bun"].includes(name) &&
			["exec", "x"].includes(words[pastFlags(words, i + 1)] ?? "")
		) {
			i = pastFlags(words, i + 1) + 1;
			if (words[i] === "--") i++;
		} else break;
	}
	return words.slice(i);
}

// A package manager's own flags that take the next word as their value: `pnpm --dir game exec`.
const VALUE_FLAGS = new Set(["--dir", "-C", "--filter", "-F", "--prefix", "--cwd", "--workspace"]);

export function pastFlags(words: string[], from: number): number {
	let i = from;
	while ((words[i] ?? "").startsWith("-")) i += VALUE_FLAGS.has(words[i] ?? "") ? 2 : 1;
	return i;
}

// Git's own options that take the next word as their value: `git -C game pull`.
const GIT_VALUE_FLAGS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);

/** A git command past git's own options, from its subcommand on, and the folder `-C` names. */
export function gitCommand(words: string[]): { args: string[]; dir: string | undefined } {
	let i = 1;
	let dir: string | undefined;
	while ((words[i] ?? "").startsWith("-")) {
		if (words[i] === "-C") dir = words[i + 1];
		i += GIT_VALUE_FLAGS.has(words[i] ?? "") ? 2 : 1;
	}
	return { args: words.slice(i), dir };
}

export const globRegExp = (glob: string) =>
	new RegExp(
		`^${glob
			.replace(/[.+^${}()|[\]\\]/g, "\\$&")
			.replaceAll("*", ".*")
			.replaceAll("?", ".")}$`,
	);

/**
 * Whether one of these commands runs the script named `file` (such as `baseline.ts`) under a JavaScript runtime:
 * as a word of it, by its name or a glob that reaches it.
 */
export function runsScript(commands: Placed[], file: string): boolean {
	return commands.some(({ words: [first = "", ...rest] }) => {
		if (!RUNTIMES.has(base(first))) return false;
		return rest.some((word) => {
			if (word.startsWith("-")) return false;
			const last = word.split(/[\\/]/).at(-1) ?? "";
			return last === file || (/[*?]/.test(last) && globRegExp(last).test(file));
		});
	});
}

/** The code an interpreter runs from its arguments (`-c "..."`, `-e "..."`) and its stdin. */
export function codeOf({ words, input }: ShellCommand): string[] {
	const [first = "", ...rest] = commandWords(words);
	return INTERPRETERS.test(base(first)) ? [...rest, ...(input === undefined ? [] : [input])] : [];
}

// A program an interpreter's code starts: os.system("a b"), subprocess.run(["a", "b"]), execSync(`a b`), spawnSync("a", ["b"]).
const STARTS =
	/\b(?:system|popen|run|call|check_call|check_output|exec(?:File)?(?:Sync)?|spawn(?:Sync)?)\(\s*\[?\s*[fr]?(["'`][^)\n]*)/gi;

const startedBy = (code: string) => [...code.matchAll(STARTS)].map(([, args = ""]) => args.replace(/["'`,[\]]+/g, " "));

/**
 * Every command `line` runs: those of the line itself, and those that `sh -c "..."`, `eval`, `find -exec`,
 * `xargs`, a shell's stdin and an interpreter's code run. Text that is only written or shown (an `echo`, a commit
 * message, a here-document that goes into a file) is no command.
 */
export function commandsIn(line: string, from = 0): ShellCommand[] {
	const found = commandsOf(line);
	const piped = new Map<ShellCommand, string[]>();
	for (const command of found) {
		const { words, input, pipe } = command;
		if (pipe === undefined) continue;
		const [first = "", ...rest] = commandWords(words);
		piped.set(pipe, [...(piped.get(command) ?? []), ...rest]);
		const shows = /^(echo|printf)$/.test(base(first));
		if (shows || /^(cat|tee)$/.test(base(first))) pipe.input ??= input ?? (shows ? rest.join(" ") : undefined);
	}
	return found.flatMap((command) => {
		const xargs = command.words.some((word) => base(word) === "xargs");
		const words = xargs ? [...command.words, ...(piped.get(command) ?? [])] : command.words;
		const [first = "", ...rest] = commandWords(words);
		const name = base(first).toLowerCase();
		const own = { ...command, words, depth: from + command.depth, ...(xargs ? { searched: true } : {}) };
		if (own.depth > 8) return [own];
		const nested = (text: string) => commandsIn(text, own.depth + 1);
		if (SHELLS.has(name)) {
			const at = rest.findIndex((word) => /^(-[a-z]*c|-command|\/c)$/i.test(word));
			// PowerShell and cmd take every word after it.
			const body = /^-[a-z]*c$/.test(rest[at] ?? "")
				? (rest[at + 1] ?? "")
				: at === -1
					? ""
					: rest.slice(at + 1).join(" ");
			return [own, ...nested(body), ...nested(command.input ?? "")];
		}
		if (name === "eval") return [own, ...nested(rest.join(" "))];
		if (name === "find") {
			const at = rest.findIndex((word) => /^-(exec|execdir|ok|okdir|delete)$/.test(word));
			if (at === -1) return [own];
			const files = rest.slice(0, at).filter((word) => !word.startsWith("-"));
			if (rest[at] === "-delete") return [own, { ...own, searched: true, words: ["rm", ...files] }];
			const end = rest.findIndex((word, i) => i > at && (word === ";" || word === "+"));
			const run = rest.slice(at + 1, end === -1 ? undefined : end);
			return [own, { ...own, searched: true, words: run.flatMap((word) => (word === "{}" ? files : [word])) }];
		}
		return [own, ...codeOf(command).flatMap(startedBy).flatMap(nested)];
	});
}

/** A command, and where it runs. */
export interface Placed {
	command: ShellCommand;
	/** Its words past what only runs it (`commandWords`). */
	words: string[];
	/** The folder it runs in, as far as the line says: past a `cd`, or `git -C`'s. */
	cwd: string;
	/** The path a word of it names, or undefined when a variable the line doesn't set is in it. */
	at: (word: string) => string | undefined;
}

export function placed(line: string, start: string): Placed[] {
	const set = new Map<string, string>();
	const dirs = [start];
	const expand = (word: string) =>
		word
			.replace(/^~(?=[/\\]|$)/, os.homedir())
			.replace(/\$(?:env:)?\{?(\w+)\}?/g, (all, name: string) => set.get(name) ?? process.env[name] ?? all);
	return commandsIn(line).map((command) => {
		const words = commandWords(command.words);
		const [first = "", ...rest] = words;
		const name = base(first).toLowerCase();
		dirs.length = Math.min(dirs.length, command.depth + 1);
		while (dirs.length <= command.depth) dirs.push(dirs.at(-1) ?? start);
		const from = dirs[command.depth] ?? start;
		const within = (dir: string) => (word: string) => {
			const named = expand(word);
			return named.includes("$") ? undefined : path.resolve(dir, named);
		};
		for (const word of words.length === 0 || name === "export" ? command.words : []) {
			const [, variable, value = ""] = /^([A-Za-z_]\w*)=(.*)$/s.exec(word) ?? [];
			if (variable !== undefined) set.set(variable, expand(value));
		}
		if (/^(cd|pushd|set-location)$/.test(name) && rest[0] !== undefined) {
			dirs[command.depth] = within(from)(rest[0]) ?? from;
		}
		const git = name === "git" ? gitCommand(words).dir : undefined;
		const cwd = git === undefined ? from : (within(from)(git) ?? from);
		return { command, words, cwd, at: within(cwd) };
	});
}
