const WRAPPERS = new Set(["sudo", "env", "time", "nohup", "exec", "command", "nice", "xargs", "stdbuf", "builtin"]);
const RUNTIMES = new Set(["node", "nodejs", "bun", "deno", "tsx", "ts-node"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "fish", "pwsh", "powershell"]);

export const base = (word: string) =>
	word
		.split(/[\\/]/)
		.at(-1)
		?.replace(/\.exe$/i, "") ?? word;

/** The commands in `command`, each as its words with quotes taken off. */
export function commandsOf(command: string): string[][] {
	const commands: string[][] = [];
	let words: string[] = [];
	let word: string | undefined;
	const endWord = () => {
		if (word !== undefined) words.push(word);
		word = undefined;
	};
	const endCommand = () => {
		endWord();
		if (words.length > 0) commands.push(words);
		words = [];
	};
	for (let i = 0; i < command.length; i++) {
		const char = command[i] ?? "";
		if (char === "'") {
			const end = command.indexOf("'", i + 1);
			word = (word ?? "") + command.slice(i + 1, end === -1 ? undefined : end);
			i = end === -1 ? command.length : end;
		} else if (char === '"') {
			let text = "";
			for (i++; i < command.length && command[i] !== '"'; i++) {
				if (command[i] === "\\" && i + 1 < command.length) i++;
				text += command[i];
			}
			word = (word ?? "") + text;
		} else if (char === "\\" && i + 1 < command.length) {
			word = (word ?? "") + command[++i];
		} else if (/\s/.test(char) && char !== "\n") {
			endWord();
		} else if (/[;&|()`\n]/.test(char)) {
			endCommand();
		} else if (!(char === "$" && command[i + 1] === "(")) {
			word = (word ?? "") + char;
		}
	}
	endCommand();
	return commands;
}

/** The command's own words, past what only runs it: variables set before it, `sudo`, `mise x --`, `pnpm exec`. */
export function commandWords(words: string[], runners = true): string[] {
	let i = 0;
	while (i < words.length) {
		const word = words[i] ?? "";
		const name = base(word);
		if (/^[A-Za-z_]\w*=/.test(word)) i++;
		else if (WRAPPERS.has(name)) {
			i++;
			while ((words[i] ?? "").startsWith("-") || /^[A-Za-z_]\w*=/.test(words[i] ?? "")) i++;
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

function pastFlags(words: string[], from: number): number {
	let i = from;
	while ((words[i] ?? "").startsWith("-")) i += VALUE_FLAGS.has(words[i] ?? "") ? 2 : 1;
	return i;
}

const globRegExp = (glob: string) =>
	new RegExp(
		`^${glob
			.replace(/[.+^${}()|[\]\\]/g, "\\$&")
			.replaceAll("*", ".*")
			.replaceAll("?", ".")}$`,
	);

/**
 * Whether `command` runs the script named `file` (such as `baseline.ts`) under a JavaScript runtime: as
 * a word of the command, by its name or a glob that reaches it, in a command that starts a runtime
 * (also through `mise x --`, `sudo`, `sh -c "..."` or `eval`).
 */
export function runsScript(command: string, file: string): boolean {
	return commandsOf(command).some((words) => {
		const [first = "", ...rest] = commandWords(words);
		const name = base(first);
		if (SHELLS.has(name)) {
			const at = rest.indexOf("-c");
			return at !== -1 && runsScript(rest[at + 1] ?? "", file);
		}
		if (name === "eval") return runsScript(rest.join(" "), file);
		if (!RUNTIMES.has(name)) return false;
		return rest.some((word) => {
			if (word.startsWith("-")) return false;
			const last = word.split(/[\\/]/).at(-1) ?? "";
			return last === file || (/[*?]/.test(last) && globRegExp(last).test(file));
		});
	});
}

/**
 * Every command `command` runs, as its words with the quotes off, and those that `sh -c "..."`, `bash -lc '...'`
 * and `eval ...` run in their bodies. Text that only sits in a quote (an `echo`, a commit message, a pull request's
 * body) is no command.
 */
export function commandsIn(command: string, depth = 0): string[][] {
	return commandsOf(command).flatMap((words) => {
		const [first = "", ...rest] = commandWords(words);
		const name = base(first);
		if (depth > 5) return [words];
		if (SHELLS.has(name)) {
			const at = rest.findIndex((word) => /^-[A-Za-z]*c$/.test(word));
			return at === -1 ? [words] : [words, ...commandsIn(rest[at + 1] ?? "", depth + 1)];
		}
		return name === "eval" ? [words, ...commandsIn(rest.join(" "), depth + 1)] : [words];
	});
}
