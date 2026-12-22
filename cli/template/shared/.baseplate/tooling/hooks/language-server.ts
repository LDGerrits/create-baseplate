// Whether Claude Code's language server plugin is on, which type-checks what its edit tools write.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { languageOf } from "../lib/game.ts";
import { realPath, toplevel } from "./project.ts";

/** The checkout a worktree was added from: the worktree's `.git` file names its folder in the `.git` of that one. */
function mainCheckout(top: string): string {
	try {
		const own = /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(top, ".git"), "utf8"))?.[1] ?? "";
		const gitDir = path.resolve(top, own);
		const common = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, "commondir"), "utf8").trim());
		return path.basename(common) === ".git" ? path.dirname(common) : top;
	} catch {
		return top;
	}
}

export function languageServerOn(root: string): boolean {
	try {
		const top = toplevel(root) ?? root;
		const main = fs.realpathSync.native(path.join(mainCheckout(top), path.relative(top, realPath(root))));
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
