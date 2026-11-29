// The place file forge opens Studio on. Studio's MCP lists each Studio by its place file's name, so
// the file is named after the checkout (and the place, in a multi-place game): an agent in a git
// worktree tells its own Studio from another checkout's by it.
import fs from "node:fs";
import path from "node:path";

export function worldPlace(dir: string = process.cwd()): string {
	const here = path.resolve(dir);
	let top = here;
	while (!fs.existsSync(path.join(top, ".git"))) {
		const up = path.dirname(top);
		if (up === top) {
			top = here;
			break;
		}
		top = up;
	}
	const name = top === here ? path.basename(here) : `${path.basename(top)}-${path.basename(here)}`;
	return `build/${name.replace(/[^\w.-]+/g, "-")}.world.rbxl`;
}
