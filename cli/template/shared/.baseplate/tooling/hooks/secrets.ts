// Whether a command shows what `.env` holds, or hands it on.
import { base, codeOf, gitCommand, type Placed } from "./shell-words.ts";

/** A word that names the file: `.env`, `../.env.local`, `--env-file=.env`, `@.env`, `HEAD:.env`, `.env*`. */
const SECRET_WORD = /(^|[/\\=@:<,])\.env(\.(?!example\b)[\w.*-]+|\*+)?$/;
/** A string in an interpreter's code that is its path, not a sentence about it. */
const SECRET_IN_CODE = /(["'`])([^\s"'`]*[/\\<])?\.env(\.(?!example\b)[\w.*-]+)?\1/;

/** Commands that list, make, change or remove a file without showing it. */
const LISTS = /^(ls|find|fd|echo|printf|basename|dirname|realpath|readlink|get-item|get-childitem)$/;
const LEAVES =
	/^(test|\[|\[\[|test-path|stat|file|du|touch|chmod|rm|unlink|del|erase|remove-item|new-item|tee|set-content|add-content|out-file)$/;
const COPIES = /^(cp|mv|copy|move|copy-item|move-item)$/;
const SEARCHES = /^([ef]?grep|rg)$/;

const isSecret = (word: string) => !/\s/.test(word) && SECRET_WORD.test(word);

export function showsSecret({ command, words }: Placed): boolean {
	if (command.reads.some(isSecret) || codeOf(command).some((code) => SECRET_IN_CODE.test(code))) return true;
	const lead = command.words.slice(0, command.words.length - words.length);
	if (lead.some(isSecret)) return true;
	const [first = "", ...rest] = words;
	const args = rest.filter((word, i) => !/^--(exclude|ignore)/.test(word) && rest[i - 1] !== "--exclude");
	if (!args.some(isSecret)) return false;
	const name = base(first).toLowerCase();
	if (LEAVES.test(name)) return false;
	// Inside `$(...)`, the name it prints is another command's argument.
	if (LISTS.test(name)) return command.captured;
	if (name === "sed") return !args.some((arg) => /^(-[a-zA-Z]*i|--in-place)/.test(arg));
	const files = args.filter((arg) => !arg.startsWith("-"));
	if (COPIES.test(name)) {
		// Under its own name the guard still knows the copy.
		const target = files.at(-1) ?? "";
		return files.slice(0, -1).some(isSecret) && !isSecret(target) && !/(^|[/\\])(\.{0,2})$/.test(target);
	}
	if (SEARCHES.test(name)) {
		if (args.some((arg) => /^(-[a-zA-Z]*[qclL]|--(quiet|count|files-with(out)?-match(es)?))$/.test(arg))) return false;
		return (args.some((arg) => /^(-e|-f|--regexp|--file)/.test(arg)) ? files : files.slice(1)).some(isSecret);
	}
	if (name === "git") {
		const [verb = "", ...flags] = gitCommand(words).args;
		if (/^(check-ignore|status|ls-files|rm)$/.test(verb)) return false;
		return verb !== "log" || flags.some((flag) => /^(-p|-u|--patch)$/.test(flag));
	}
	return true;
}
