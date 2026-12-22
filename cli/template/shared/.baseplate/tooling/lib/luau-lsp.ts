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
	if (fs.existsSync(link)) return link;
	fs.mkdirSync(path.dirname(link), { recursive: true });
	try {
		fs.symlinkSync(root, link, "junction");
	} catch {
		// Another run made it just now, or it leads to a folder that is gone.
		if (fs.existsSync(link)) return link;
		fs.rmSync(link, { force: true });
		fs.symlinkSync(root, link, "junction");
	}
	return link;
}

/** A problem with its file named from the root: luau-lsp names some in full, on Windows with a `c:` for `C:`. */
export function fromRoot(line: string, root: string, api: typeof path = path): string {
	return line.replace(/^.+?\.luau?(?=(?: \[.*?\])?\(\d+,\d+\): )/, (file) =>
		api.relative(root, api.resolve(file)).replaceAll("\\", "/"),
	);
}
