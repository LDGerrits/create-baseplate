// r-interface's Windows build, run from WSL. Linux there has no driver for the GPU, so a window of the Linux
// build draws about 10 frames a second; the Windows build of the same release draws on the GPU, and
// reads the project from where it is.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { download } from "../lib/download.ts";
import { wslLocalAppData } from "./studio.ts";

export const isWsl = () => process.platform === "linux" && /microsoft/i.test(os.release());

export interface WindowsRInterface {
	exe: string;
	env: NodeJS.ProcessEnv;
	/** A file's path, as a Windows program takes it. */
	path: (file: string) => string;
}

const SECTION = '[tools."github:Anime-Vanguards/r-interface"."platforms.windows-x64"]';

/** The Windows download mise.lock pins, beside the Linux one that is installed. */
export function lockedWindowsRInterface(lock: string): { url: string; sha256: string } | undefined {
	const at = lock.indexOf(SECTION);
	if (at === -1) return undefined;
	const section = lock.slice(at + SECTION.length).split("\n[")[0] ?? "";
	const sha256 = /^checksum = "sha256:([0-9a-f]{64})"/m.exec(section)?.[1];
	const url = /^url = "(https:[^"]+)"/m.exec(section)?.[1];
	return sha256 && url ? { url, sha256 } : undefined;
}

const windowsPath = (file: string) => spawnSync("wslpath", ["-w", file], { encoding: "utf8" }).stdout?.trim() || file;

const UNUSED_DAYS = 14;

/**
 * Marks `using` as used now and deletes the other versions in `folder` that no game used for UNUSED_DAYS,
 * so games pinning different versions don't take turns downloading theirs again.
 */
export function pruneUnused(folder: string, using: string, now = Date.now()): void {
	const time = new Date(now);
	fs.utimesSync(using, time, time);
	for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
		// A name with a dot is a download under way.
		if (!entry.isDirectory() || entry.name.includes(".")) continue;
		const other = path.join(folder, entry.name);
		if (other === using) continue;
		if (now - fs.statSync(other).mtimeMs > UNUSED_DAYS * 86_400_000) fs.rmSync(other, { recursive: true, force: true });
	}
}

/** Downloads it once, into the Windows user's AppData. A string says why it can't be used. */
export async function windowsRInterface(root: string): Promise<WindowsRInterface | string> {
	const local = wslLocalAppData();
	if (local === undefined) return "Windows has no Roblox Studio";
	let lock = "";
	try {
		lock = fs.readFileSync(path.join(root, "mise.lock"), "utf8");
	} catch {}
	const pinned = lockedWindowsRInterface(lock);
	if (pinned === undefined) return "mise.lock pins no Windows build of r-interface (run `mise lock`)";
	const dir = path.join(local, "baseplate", "r-interface", pinned.sha256.slice(0, 16));
	const exe = path.join(dir, "r-interface.exe");
	if (!fs.existsSync(exe)) {
		console.log("Getting r-interface for Windows, once (34 MB)…");
		const partial = `${dir}.${process.pid}`;
		try {
			const response = await download(pinned.url);
			if (!response.ok) throw new Error(`${pinned.url} answered ${response.status}`);
			const zip = Buffer.from(await response.arrayBuffer());
			if (createHash("sha256").update(zip).digest("hex") !== pinned.sha256) {
				throw new Error("the download doesn't match mise.lock's checksum");
			}
			fs.mkdirSync(partial, { recursive: true });
			const archive = path.join(partial, "r-interface.zip");
			fs.writeFileSync(archive, zip);
			// Windows' own tar reads zips; WSL may have no unzip.
			const unpacked = spawnSync(
				"/mnt/c/Windows/System32/tar.exe",
				["-xf", windowsPath(archive), "-C", windowsPath(partial)],
				{ encoding: "utf8" },
			);
			if (unpacked.status !== 0) throw new Error(unpacked.error?.message ?? unpacked.stderr.trim());
			fs.rmSync(archive);
			fs.rmSync(dir, { recursive: true, force: true });
			fs.renameSync(partial, dir);
		} catch (error) {
			fs.rmSync(partial, { recursive: true, force: true });
			return `couldn't get r-interface for Windows (${(error as Error).message})`;
		}
	}
	pruneUnused(path.dirname(dir), dir);
	// WSL passes a Windows program only the variables WSLENV names; /p translates a path.
	const WSLENV = [process.env.WSLENV, "R_INTERFACE_ROBLOX_CONTENT/p:R_OBJECT_ROBLOX_CONTENT/p"]
		.filter(Boolean)
		.join(":");
	return { exe, env: { ...process.env, WSLENV }, path: windowsPath };
}
