// Roblox Studio on Windows, seen from WSL: the tools that need it (r-interface's fonts, jest-roblox, Studio's
// MCP server) can't find it there by themselves.
import fs from "node:fs";
import path from "node:path";

export interface Files {
	exists: (file: string) => boolean;
	readDir: (dir: string) => string[];
}

const realFiles: Files = {
	exists: (file) => fs.existsSync(file),
	readDir: (dir) => {
		try {
			return fs.readdirSync(dir);
		} catch {
			return [];
		}
	},
};

const STUDIO = "RobloxStudioBeta.exe";

/** From WSL, the Local AppData folder (/mnt/c/Users/<user>/AppData/Local) of the Windows user who has Studio installed. */
export function wslLocalAppData(files: Files = realFiles): string | undefined {
	for (const user of files.readDir("/mnt/c/Users")) {
		const local = path.posix.join("/mnt/c/Users", user, "AppData", "Local");
		const versions = path.posix.join(local, "Roblox", "Versions");
		if (files.readDir(versions).some((version) => files.exists(path.posix.join(versions, version, STUDIO)))) {
			return local;
		}
	}
	return undefined;
}

function windowsStudio(): string | undefined {
	const local = wslLocalAppData();
	if (local === undefined) return undefined;
	const versions = path.join(local, "Roblox", "Versions");
	return fs
		.readdirSync(versions)
		.map((version) => path.join(versions, version))
		.filter((dir) => fs.existsSync(path.join(dir, STUDIO)))
		.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
}

export function studioDefaults(): Record<string, string> {
	const studio = windowsStudio();
	if (studio === undefined) return {};
	return {
		R_INTERFACE_ROBLOX_CONTENT: path.join(studio, "content"),
		JEST_ROBLOX_STUDIO_PATH: path.join(studio, STUDIO),
		JEST_ROBLOX_PLUGINS_DIR: path.join(studio, "..", "..", "Plugins"),
	};
}

/**
 * Points r-interface, and the r-object it runs to draw the world, at Studio's content folder (fonts, player
 * scripts, built-in textures), which neither finds from WSL by itself. Returns whether one is set.
 */
export function useStudioContent(env: NodeJS.ProcessEnv = process.env): boolean {
	const content = env.R_INTERFACE_ROBLOX_CONTENT || studioDefaults().R_INTERFACE_ROBLOX_CONTENT;
	if (!content) return false;
	env.R_INTERFACE_ROBLOX_CONTENT = content;
	env.R_OBJECT_ROBLOX_CONTENT ||= content;
	return true;
}
