import path from "node:path";
import { type Check, ok, warn } from "./check.ts";
import type { Host } from "./host.ts";

/** The files Rojo's Studio plugin is installed as: by `rojo plugin install`, by hand, or by rbx-forge. */
const PLUGIN_FILES = ["RojoManagedPlugin.rbxm", "Rojo.rbxm", "Rojo.rbxmx", "ForgePlugin.rbxm"];
const ROJO_DOCS = "https://rojo.space/docs/v7/getting-started/installation/";
const STUDIO_DOWNLOAD = "https://create.roblox.com/landing";

interface Studio {
	installed: boolean;
	/** Where Studio on this machine keeps plugins. */
	plugins: string | undefined;
	where?: string;
}

/** Roblox Studio on this machine: Windows', macOS', or from WSL the Windows one under /mnt/c. */
export function findStudio(host: Host): Studio {
	const windows = (local: string, join: (...parts: string[]) => string): Studio => {
		const versions = join(local, "Roblox", "Versions");
		return {
			installed: host.readDir(versions).some((version) => host.exists(join(versions, version, "RobloxStudioBeta.exe"))),
			plugins: join(local, "Roblox", "Plugins"),
			where: join(local, "Roblox"),
		};
	};
	if (host.platform === "win32") {
		return windows(host.env.LOCALAPPDATA ?? path.win32.join(host.home, "AppData", "Local"), path.win32.join);
	}
	if (host.platform === "darwin") {
		const app = "/Applications/RobloxStudio.app";
		return {
			installed: host.exists(app),
			plugins: path.posix.join(host.home, "Documents", "Roblox", "Plugins"),
			where: app,
		};
	}
	if (host.platform === "linux" && host.isWsl()) {
		for (const user of host.readDir("/mnt/c/Users")) {
			const found = windows(path.posix.join("/mnt/c/Users", user, "AppData", "Local"), path.posix.join);
			if (found.installed) return found;
		}
	}
	return { installed: false, plugins: undefined };
}

export function studioChecks(host: Host): Check[] {
	if (host.platform === "linux" && !host.isWsl()) {
		return [ok("studio", "Roblox Studio doesn't run on Linux; a game's check, tests and UI pictures don't need it")];
	}
	const studio = findStudio(host);
	if (!studio.installed || studio.plugins === undefined) {
		return [
			warn(
				"studio",
				"Roblox Studio isn't installed; only playing the game and the Studio tasks need it.",
				`Install Roblox Studio${host.isWsl() ? " on Windows" : ""}: ${STUDIO_DOWNLOAD}`,
			),
		];
	}
	const found = PLUGIN_FILES.find((file) => host.readDir(studio.plugins ?? "").includes(file));
	return [
		ok("studio", `Roblox Studio is installed (${studio.where})`),
		found !== undefined
			? ok("rojo-plugin", `Rojo's Studio plugin is installed (${found})`)
			: warn(
					"rojo-plugin",
					`Rojo's Studio plugin isn't in ${studio.plugins}. A copy installed from the Creator Store isn't seen here.`,
					host.isWsl()
						? `Install it in Windows' Studio: ${ROJO_DOCS}`
						: `In a game: mise x -- rojo plugin install (or see ${ROJO_DOCS})`,
				),
	];
}
