// The guard refuses an edit of Baseplate's folder; this is the same for a shell command that writes
// there. The game's record is judged by the check, and node_modules is only installed packages.
import path from "node:path";
import { realPath } from "./project.ts";
import { base, gitCommand, type Placed } from "./shell-words.ts";

const PROTECTED = /(^|\/)\.baseplate($|\/(?!project\.json$))/;
const REMOVES = /^(rm|unlink|del|erase|rd|rmdir|remove-item)$/;
const MOVES = /^(mv|move-item)$/;
const WRITES_ARGUMENTS = /^(tee|truncate|set-content|add-content|out-file|new-item)$/;
const WRITES_LAST = /^(cp|ln|install|rsync|copy|copy-item)$/;

/**
 * The words of a command that name what it writes, and what it deletes or moves away. `inFolder` are the names
 * what it copies or moves gets when the last word is a folder.
 */
export function writtenBy({ command, words }: Placed): { written: string[]; inFolder: string[]; removed: string[] } {
	const [first = "", ...rest] = base(words[0] ?? "") === "git" ? gitCommand(words).args : words;
	const name = base(first).toLowerCase();
	const args = rest.filter((arg) => !arg.startsWith("-"));
	const found = { written: [...command.writes], inFolder: [] as string[], removed: [] as string[] };
	// Past `git`, only these two of the names below are git's own commands.
	if (base(words[0] ?? "") === "git" && !/^(rm|mv)$/.test(name)) return found;
	if (REMOVES.test(name)) found.removed.push(...args);
	else if (WRITES_ARGUMENTS.test(name)) found.written.push(...args);
	else if (MOVES.test(name) || WRITES_LAST.test(name)) {
		const sources = args.slice(0, -1);
		const to = args.at(-1);
		if (MOVES.test(name)) found.removed.push(...sources);
		if (to !== undefined) {
			found.written.push(to);
			found.inFolder.push(...sources.map((from) => path.posix.join(to, base(from))));
		}
	} else if ((name === "sed" || name === "perl") && rest.some((arg) => /^(-[a-zA-Z]*i|--in-place)/.test(arg))) {
		found.written.push(...args);
	}
	return found;
}

export function writesTooling(placed: Placed, root: string): boolean {
	const protects = (word: string) => {
		const file = placed.at(word);
		// Where a variable leads is unknown, so the rest of the path decides.
		const named = file === undefined ? word : path.relative(root, realPath(file)).split(path.sep).join("/");
		return (
			PROTECTED.test(named) && !/^\.\.(\/|$)/.test(named) && !path.isAbsolute(named) && !named.includes("node_modules")
		);
	};
	const { written, removed } = writtenBy(placed);
	return [...written, ...removed].some(protects);
}
