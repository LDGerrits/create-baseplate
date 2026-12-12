import fs from "node:fs";
import path from "node:path";
import { folderProblem, REPLACED } from "./scaffold.ts";

// Beside the target, so moving into place is a rename; inside it when the folder holding it isn't ours to write in.
function stagingFolder(target: string): string {
	const prefix = `.${path.basename(target)}-baseplate-staging-`;
	try {
		return fs.mkdtempSync(path.join(path.dirname(target), prefix));
	} catch {
		fs.mkdirSync(target, { recursive: true });
		return fs.mkdtempSync(path.join(target, prefix));
	}
}

/**
 * Builds into a folder beside the target and moves the result in, so a build that fails leaves the target as
 * it was, and the same command can run again. The target may be the current folder, which holds a `.git` or a
 * LICENSE: those stay, and the README, .gitignore and .gitattributes the build writes replace the folder's.
 */
export function intoFolder<T>(dir: string, build: (staging: string) => T): { built: T; replaced: string[] } {
	const target = path.resolve(dir);
	const problem = folderProblem(target);
	if (problem !== undefined) throw new Error(problem);
	const present = fs.existsSync(target) ? fs.readdirSync(target) : [];
	fs.mkdirSync(path.dirname(target), { recursive: true });
	const staging = stagingFolder(target);
	try {
		const built = build(staging);
		fs.mkdirSync(target, { recursive: true });
		for (const entry of fs.readdirSync(staging)) {
			fs.rmSync(path.join(target, entry), { recursive: true, force: true });
			fs.renameSync(path.join(staging, entry), path.join(target, entry));
		}
		return { built, replaced: present.filter((file) => REPLACED.has(file)) };
	} finally {
		fs.rmSync(staging, { recursive: true, force: true });
	}
}
