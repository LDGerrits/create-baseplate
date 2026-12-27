import fs from "node:fs";
import path from "node:path";
import { gitEnv, spawnSync } from "../lib/spawn.ts";
import { canonical, mainCheckout } from "./worktree.ts";

const HOOKS = ".githooks";

/** Whose `.githooks` a `core.hooksPath` names: this checkout's, its main checkout's, or neither's. */
export function hooksOf(hooksPath: string, root: string, mainRoot: string | undefined): "own" | "main" | undefined {
	if (hooksPath === HOOKS) return "own";
	const named = path.resolve(root, hooksPath);
	const isIn = (checkout: string) => {
		const ours = path.join(checkout, HOOKS);
		return fs.existsSync(named) && fs.existsSync(ours) && canonical(named) === canonical(ours);
	};
	if (isIn(root)) return "own";
	return mainRoot !== undefined && isIn(mainRoot) ? "main" : undefined;
}

/**
 * Has git run the checkout's own hooks, unless it runs someone else's: then returns their path. Claude Code writes the
 * main checkout's full path on making a worktree, and every worktree would run the hooks of that one's branch.
 */
export function setHooksPath(root: string): string | undefined {
	const git = (...args: string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8", env: gitEnv() });
	const current = git("config", "--get", "core.hooksPath").stdout.trim();
	if (current !== "" && hooksOf(current, root, mainCheckout(root)) === undefined) return current;
	git("config", "core.hooksPath", HOOKS);
	return undefined;
}
