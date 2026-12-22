// The files of edits whose hook ran out of time, for the next edit's hook to check with its own. Each hook keeps
// a list while it works, named after its process: one whose process is gone is left over.
import fs from "node:fs";
import path from "node:path";
import { isRunning } from "../lib/turns.ts";
import { cacheFile, writeCache } from "./project.ts";

export interface Unchecked {
	files: string[];
	/** Nothing else type-checks them. */
	types: boolean;
}

// Every agent tool ends the edit hook well before this.
const HOOK_MS = 60_000;

const FOLDER = "baseplate-unchecked";
const folderOf = (root: string, session = "any") => cacheFile(root, path.join(FOLDER, encodeURIComponent(session)));

/** Keeps these files as unchecked until the returned function is called, or for the next hook if it never is. */
export function keepUnchecked(root: string, session: string | undefined, unchecked: Unchecked): () => void {
	const file = path.join(folderOf(root, session), `${process.pid}`);
	writeCache(file, JSON.stringify(unchecked));
	return () => fs.rmSync(file, { force: true });
}

/** Takes over the files that hooks of this session left unchecked. */
export function takeUnchecked(root: string, session: string | undefined): Unchecked {
	const folder = folderOf(root, session);
	const left: Unchecked = { files: [], types: false };
	let names: string[] = [];
	try {
		names = fs.readdirSync(folder);
	} catch {}
	for (const name of names) {
		const file = path.join(folder, name);
		try {
			if (isRunning(Number(name)) && fs.statSync(file).mtimeMs > Date.now() - HOOK_MS) continue;
			const { files, types } = JSON.parse(fs.readFileSync(file, "utf8")) as Unchecked;
			left.files.push(...files.filter((one) => fs.existsSync(path.join(root, one))));
			left.types ||= types;
		} catch {}
		fs.rmSync(file, { force: true });
	}
	return { files: [...new Set(left.files)], types: left.types };
}

/** For once the whole check passed, which covers every file of every session. */
export const forgetUnchecked = (root: string) => fs.rmSync(cacheFile(root, FOLDER), { recursive: true, force: true });
