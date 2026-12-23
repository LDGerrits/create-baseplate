// `mise run lint [file or folder]...`: what the hook after an edit says of these files, without an edit: the
// linters' problems, after the same fixes, and the source rules'. All of the game's code when it names none.
import fs from "node:fs";
import path from "node:path";
import { enter, LUAU, under } from "../hooks/edit.ts";
import { lintProblems } from "../hooks/edited.ts";
import { filesIn, type GameModel, gameModel, gameRoot } from "../lib/game.ts";

/** The code the arguments name, from the game's root, and those that name none. */
export function codeOf(
	args: readonly string[],
	model: Pick<GameModel, "root" | "roots" | "tests">,
	cwd = model.root,
): { files: string[]; none: string[] } {
	const code = (file: string) => LUAU.test(file) || (/\.tsx?$/.test(file) && under(model.roots, file));
	const files = new Set<string>();
	const none: string[] = [];
	for (const arg of args.length > 0 ? args : [...model.roots, ...model.tests]) {
		const at = path.relative(model.root, path.resolve(args.length > 0 ? cwd : model.root, arg)) || ".";
		const file = at.split(path.sep).join("/");
		const found = fs.statSync(path.join(model.root, file), { throwIfNoEntry: false })?.isFile()
			? [file]
			: filesIn(model.root, [file]);
		const kept = found.filter(code);
		if (kept.length === 0 && args.length > 0) none.push(arg);
		for (const one of kept) files.add(one);
	}
	return { files: [...files].sort(), none };
}

if (import.meta.main) {
	const root = gameRoot();
	enter(root);
	const model = gameModel(root);
	const { files, none } = codeOf(process.argv.slice(2), model);
	for (const arg of none) console.error(`✗ ${arg} is no code of this game, nor a folder with some`);
	const { problems, notes } = await lintProblems(files, root, model);
	for (const line of [...problems, ...notes]) console.log(line);
	const count = files.length === 1 ? "1 file" : `${files.length} files`;
	if (problems.length > 0)
		console.log(`✗ ${problems.length === 1 ? "a problem" : `${problems.length} problems`} in ${count}`);
	else if (files.length > 0) console.log(`✓ ${count} without a problem`);
	process.exit(problems.length > 0 || none.length > 0 ? 1 : 0);
}
