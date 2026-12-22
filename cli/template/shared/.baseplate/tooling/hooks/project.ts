// The project folder a hook acts on, in the session's own checkout. In a worktree session the hook
// file and CLAUDE_PROJECT_DIR can still be in the main checkout, so the checkout comes from the
// session's folder, and the project's place inside the repo (the root, or a subfolder of a bigger
// repo) from where this file sits.
import fs from "node:fs";
import path from "node:path";

/** The path with its links followed, as far as it exists. */
export function realPath(file: string): string {
	try {
		return fs.realpathSync(file);
	} catch {
		const up = path.dirname(file);
		return up === file ? file : path.join(realPath(up), path.basename(file));
	}
}

// The checkout a folder is in, as `git rev-parse --show-toplevel` says it, without starting git: a hook runs before
// and after every command.
export function toplevel(dir: string): string | undefined {
	for (let at = realPath(path.resolve(dir)); ; at = path.dirname(at)) {
		if (fs.existsSync(path.join(at, ".git"))) return at;
		if (path.dirname(at) === at) return undefined;
	}
}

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
