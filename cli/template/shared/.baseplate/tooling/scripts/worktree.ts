import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const canonical = (dir: string) => fs.realpathSync.native(path.resolve(dir));

export function mainCheckout(dir: string): string | undefined {
	const git = spawnSync(
		"git",
		["rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir", "--show-prefix"],
		{ cwd: dir, encoding: "utf8" },
	);
	if (git.status !== 0) return undefined;
	const [commonDir = "", ownDir = "", prefix = ""] = git.stdout.split(/\r?\n/);
	if (canonical(commonDir) === canonical(ownDir) || path.basename(commonDir) !== ".git") return undefined;
	const folder = path.join(path.dirname(commonDir), prefix);
	return fs.existsSync(folder) ? canonical(folder) : undefined;
}
