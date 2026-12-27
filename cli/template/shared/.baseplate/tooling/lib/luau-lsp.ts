import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * The folder to run `luau-lsp analyze` in: on Windows it can't read a working folder with letters
 * outside ASCII, such as one in `C:\Users\Jürgen`, so it gets a junction to it whose path has none.
 */
export function analyzeFolder(root: string, platform = process.platform, links = process.env.ProgramData): string {
	if (platform !== "win32" || links === undefined || /^[\x20-\x7e]*$/.test(root)) return root;
	const link = path.join(links, "baseplate", createHash("sha256").update(root).digest("hex").slice(0, 16));
	const leads = () => {
		try {
			return fs.realpathSync.native(link) === fs.realpathSync.native(root);
		} catch {
			return false;
		}
	};
	if (leads()) return link;
	fs.mkdirSync(path.dirname(link), { recursive: true });
	// Windows makes a junction as an empty folder first, and steps that run at once ask for the same one: each makes
	// its own, which gets the name they look for once it is done.
	const made = `${link}-${process.pid}`;
	fs.rmSync(made, { force: true });
	fs.symlinkSync(root, made, "junction");
	try {
		fs.renameSync(made, link);
	} catch {
		if (leads()) {
			fs.rmSync(made, { force: true });
			return link;
		}
		// It leads to a folder that is gone, or is a junction that was never finished.
		if (fs.lstatSync(link).isSymbolicLink()) fs.rmSync(link);
		else fs.rmdirSync(link);
		fs.renameSync(made, link);
	}
	return link;
}

/** A problem with its file named from the root: luau-lsp names some in full, on Windows with a `c:` for `C:`. */
export function fromRoot(line: string, root: string, api: typeof path = path): string {
	return line.replace(/^.+?\.luau?(?=(?: \[.*?\])?\(\d+,\d+\): )/, (file) =>
		api.relative(root, api.resolve(file)).replaceAll("\\", "/"),
	);
}
