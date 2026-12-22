import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Whether the project's packages are there: a new clone or worktree has none until a task installs them. */
export function installed(root: string): boolean {
	const has = (file: string) => fs.existsSync(path.join(root, file));
	return (
		has(".baseplate/tooling/node_modules/.modules.yaml") &&
		(!has("package.json") || has("node_modules")) &&
		(!has("wally.toml") || has("Packages"))
	);
}

/** Puts mise's tools on the PATH: `.agents/hooks/run` starts the edit hook without them. */
export function useTools(root: string): void {
	const { stdout } = spawnSync("mise", ["env", "--json"], { cwd: root, encoding: "utf8" });
	try {
		Object.assign(process.env, JSON.parse(stdout));
	} catch {}
}

/** Installs the packages, as every task does first, when they aren't there: the hooks' scripts import them. */
export function installPackages(root: string, timeout: number): void {
	if (installed(root)) return;
	spawnSync("mise", ["run", "--quiet", "deps"], {
		cwd: root,
		stdio: "ignore",
		shell: process.platform === "win32",
		timeout,
	});
}
