// The moments a person flagged (F8) while playing in a window: r-interface saves each as a folder, named by
// its time, with a screenshot, their note and every input up to it, which it can play again.
import fs from "node:fs";
import path from "node:path";

export const FLAGS = "build/flags";

/** The flags in `dir`, oldest first. */
export function flagsIn(dir: string): string[] {
	try {
		return fs
			.readdirSync(dir)
			.filter((name) => fs.existsSync(path.join(dir, name, "bundle.json")))
			.sort();
	} catch {
		return [];
	}
}

export function noteOf(flag: string): string {
	try {
		return fs.readFileSync(path.join(flag, "note.txt"), "utf8").trim();
	} catch {
		return "";
	}
}

/** Whether r-interface's Windows build saved the flag. Only that build replays it to the same picture. */
export function savedOnWindows(flag: string): boolean {
	try {
		const bundle = JSON.parse(fs.readFileSync(path.join(flag, "bundle.json"), "utf8"));
		return String(bundle.build?.exe).endsWith(".exe");
	} catch {
		return false;
	}
}

/**
 * A copy of the flag, in `into`, that replays the game in `cwd`: r-interface replays in the folder the flag
 * was saved from, which isn't this one after a move, or in another worktree.
 */
export function flagFor(flag: string, cwd: string, into: string): string {
	fs.cpSync(flag, into, { recursive: true });
	const file = path.join(into, "bundle.json");
	const bundle = JSON.parse(fs.readFileSync(file, "utf8")) as { options?: { cwd?: string } };
	if (bundle.options) bundle.options.cwd = cwd;
	fs.writeFileSync(file, JSON.stringify(bundle));
	return into;
}

/** Takes `--flag [name]` out of the arguments: `name` is undefined for the newest. */
export function takeFlag(args: string[]): { asked: boolean; name?: string; rest: string[] } {
	const at = args.indexOf("--flag");
	if (at === -1) return { asked: false, rest: args };
	// A flag's name starts with its date; anything else after --flag is an action.
	const name = /^\d{8}-/.test(args[at + 1] ?? "") ? args[at + 1] : undefined;
	return {
		asked: true,
		...(name === undefined ? {} : { name }),
		rest: args.filter((_, i) => i !== at && !(name !== undefined && i === at + 1)),
	};
}
