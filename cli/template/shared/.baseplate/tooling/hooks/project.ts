// The project folder a hook acts on, in the session's own checkout. In a worktree session the hook
// file and CLAUDE_PROJECT_DIR can still be in the main checkout, so the checkout comes from the
// session's folder, and the project's place inside the repo (the root, or a subfolder of a bigger
// repo) from where this file sits.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { languageOf } from "../lib/game.ts";

const toplevel = (dir: string) => {
	const result = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
	return result.status === 0 ? result.stdout.trim() : undefined;
};

// The project these hooks belong to: the nearest folder above them with a mise.toml, wherever they
// sit in it (a created game's .baseplate/tooling/hooks, an adopted project's .agents/hooks).
function hooksProject(): string {
	let dir = import.meta.dirname;
	while (!fs.existsSync(path.join(dir, "mise.toml")) && path.dirname(dir) !== dir) dir = path.dirname(dir);
	return dir;
}

export function projectRoot(sessionDir: string): string | undefined {
	const here = fs.realpathSync(hooksProject());
	const hereTop = toplevel(here);
	const sessionTop = toplevel(sessionDir);
	if (hereTop !== undefined && sessionTop !== undefined) return path.join(sessionTop, path.relative(hereTop, here));
	if (hereTop !== undefined) return undefined;
	try {
		const inside = path.relative(here, fs.realpathSync(path.resolve(sessionDir)));
		return inside.startsWith("..") || path.isAbsolute(inside) ? undefined : here;
	} catch {
		return undefined;
	}
}

// The reply format a hook speaks, from its first argument: each agent tool reads its own. Codex
// reads Claude Code's.
export type Format = "claude" | "cursor" | "copilot" | "gemini";

export function formatArg(arg: string | undefined): Format {
	return arg === "cursor" || arg === "copilot" || arg === "gemini" ? arg : "claude";
}

export function languageServerOn(root: string): boolean {
	try {
		// A git hook's variables (GIT_DIR, GIT_INDEX_FILE) would point git at another repository.
		const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
		const git = (...args: string[]) =>
			spawnSync("git", ["rev-parse", "--path-format=absolute", ...args], { cwd: root, encoding: "utf8", env });
		const common = git("--git-common-dir").stdout.trim();
		const own = git("--git-dir").stdout.trim();
		const prefix = spawnSync("git", ["rev-parse", "--show-prefix"], { cwd: root, encoding: "utf8", env }).stdout.trim();
		const linked =
			common !== "" && own !== "" && path.resolve(common) !== path.resolve(own) && path.basename(common) === ".git";
		const main = fs.realpathSync.native(linked ? path.join(path.dirname(common), prefix) : root);
		const marketplace = `baseplate-${createHash("sha256").update(main).digest("hex").slice(0, 8)}`;
		const settings = JSON.parse(fs.readFileSync(path.join(main, ".claude", "settings.local.json"), "utf8")) as {
			enabledPlugins?: Record<string, boolean>;
		};
		const plugin = languageOf(root) === "typescript" ? "roblox-ts" : "luau";
		return settings.enabledPlugins?.[`${plugin}@${marketplace}`] === true;
	} catch {
		return false;
	}
}
