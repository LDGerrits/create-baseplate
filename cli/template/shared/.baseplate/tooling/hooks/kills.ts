import { base, commandWords, type Placed, type ShellCommand } from "./shell-words.ts";

export const KILLS_BY_NAME =
	"Other agents, games and Studio sessions run on this machine, and your own processes have this folder in their arguments, so a name or a pattern can hit any of them, or you. Stop what you started with the tool that started it (a background task), or by its pid: keep it from the start (`$!`), or find it with `ps -ef`, check that it is yours, and `kill <pid>` (PowerShell: `Stop-Process -Id <pid>`). A Studio you opened closes with `mise run studio:stop`.";

const nameOf = ([first = ""]: string[]) => base(first).toLowerCase();
const has = (words: string[], flag: RegExp) => words.slice(1).some((word) => flag.test(word));

/** Picked by the pid that started them, by a pid file, or not signalled at all. */
const PKILL_ASKS = /^(-P\d*|--parent(=.*)?|-F|--pidfile(=.*)?|-0|-l|-h|--help|-V|--version)$/;

/** A command whose output is the pids of whatever matches it. */
function finds(words: string[]): boolean {
	const name = nameOf(words);
	if (name === "pidof" || name === "fuser") return true;
	// Asked about a pid the line already has, or its children, these find nothing else.
	if (name === "pgrep") return !has(words, /^(-P\d*|--parent(=.*)?)$/);
	if (name === "lsof") return !has(words, /^-p\d*$/);
	if (name === "ps") return !has(words, /^(-[a-zA-Z]*p\d*|--p?pid(=.*)?)$/);
	return (name === "get-process" || name === "gps") && !has(words, /^-id$/i);
}

/** Whether a command's output is piped, however far, to one that `takes` it. */
function reaches(command: ShellCommand, takes: (words: string[]) => boolean): boolean {
	for (let next = command.pipe; next !== undefined; next = next.pipe) if (takes(next.words)) return true;
	return false;
}

const throughXargs = (words: string[]) => words.some((word) => base(word) === "xargs");
const readsPids = (words: string[]) =>
	throughXargs(words) ? words.some((word) => base(word) === "kill") : nameOf(commandWords(words)) === "read";

/** Whether a command kills processes it picks by name, pattern or port, and not by a pid the agent has. */
export function killsByName(commands: Placed[]): boolean {
	const found = commands.filter(({ words }) => finds(words));
	const listed = found.some(({ command }) => command.captured || reaches(command, readsPids));
	return commands.some(({ command, words }) => {
		const name = nameOf(words);
		if (name === "pkill") return !has(words, PKILL_ASKS);
		if (name === "killall") return !has(words, /^(-0|-l|-h|--help|-V|--version)$/);
		if (name === "taskkill") return has(words, /^(\/{1,2}|-)(im|fi)$/i);
		if (name === "fuser") return has(words, /^(-[a-zA-Z]*k[a-zA-Z]*|--kill)$/);
		if (!["kill", "stop-process", "spps"].includes(name)) return false;
		if (has(words, /^-(n|na|nam|name|processname)$/i)) return true;
		if (name !== "kill") {
			return found.some((one) => reaches(one.command, (next) => /^(stop-process|spps|kill)$/.test(nameOf(next))));
		}
		if (has(words, /^(-0|-l|-L)$/)) return false;
		const held = words.slice(1).some((word) => word.includes("$") && word !== "$!" && word !== "$$");
		return listed && (held || throughXargs(command.words));
	});
}
