// The guard refuses an edit of Baseplate's folder; this is the same for a shell command that writes
// there. The game's record is judged by the check, and node_modules is only installed packages.
import path from "node:path";
import { realPath } from "./project.ts";
import { base, gitCommand, type Placed } from "./shell-words.ts";

const PROTECTED = /(^|\/)\.baseplate($|\/(?!project\.json$))/;
const WRITES_ARGUMENTS =
	/^(rm|mv|tee|truncate|unlink|del|erase|rd|rmdir|remove-item|move-item|set-content|add-content|out-file|new-item)$/;
const WRITES_LAST = /^(cp|ln|install|rsync|copy|copy-item)$/;

export function writesTooling({ command, words, at }: Placed, root: string): boolean {
	const protects = (word: string) => {
		const file = at(word);
		// Where a variable leads is unknown, so the rest of the path decides.
		const named = file === undefined ? word : path.relative(root, realPath(file)).split(path.sep).join("/");
		return (
			PROTECTED.test(named) && !/^\.\.(\/|$)/.test(named) && !path.isAbsolute(named) && !named.includes("node_modules")
		);
	};
	if (command.writes.some(protects)) return true;
	const [first = "", ...args] = words;
	const name = base(first).toLowerCase();
	if (name === "git") {
		const [verb = "", ...files] = gitCommand(words).args;
		return /^(rm|mv)$/.test(verb) && files.some(protects);
	}
	if (WRITES_ARGUMENTS.test(name)) return args.some(protects);
	if (name === "sed" || name === "perl") {
		return args.some((arg) => /^(-[a-zA-Z]*i|--in-place)/.test(arg)) && args.some(protects);
	}
	return WRITES_LAST.test(name) && protects(args.at(-1) ?? "");
}
