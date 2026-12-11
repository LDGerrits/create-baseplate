// The guard refuses an edit of Baseplate's folder; this is the same for a shell command that writes
// there. The game's record is judged by the check, and node_modules is only installed packages.
const PROTECTED = /(^|\/)\.baseplate($|\/(?!project\.json$))/;
const protects = (word: string) => PROTECTED.test(word) && !word.includes("node_modules");

export function writesTooling(command: string): boolean {
	// A quoted path still counts; quoted text with spaces is a message or a script.
	const text = command.replace(/"([^"\s]*)"|'([^'\s]*)'/g, "$1$2").replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
	return text.split(/;|&&|\|\||\||\n/).some((part) => {
		if ([...part.matchAll(/>>?\s*([^\s>&]+)/g)].some(([, target = ""]) => protects(target))) return true;
		const words = part.trim().split(/\s+/);
		const [name, ...args] = words[0] === "sudo" ? words.slice(1) : words;
		if (name === "rm" || name === "mv" || name === "tee" || name === "truncate" || name === "unlink") {
			return args.some(protects);
		}
		if (name === "sed") return args.some((arg) => /^(-[a-zA-Z]*i|--in-place)/.test(arg)) && args.some(protects);
		if (name === "cp" || name === "ln") return protects(args.at(-1) ?? "");
		return false;
	});
}
