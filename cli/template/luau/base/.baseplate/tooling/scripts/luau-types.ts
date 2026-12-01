// The types luau-lsp and Selene read, kept in .luau-lsp/ (and Selene's roblox.yml) so the check
// runs offline once they are there: Roblox's API for the installed luau-lsp, Lune's for the tooling's
// Lune scripts (.baseplate/tooling/scripts/.luaurc aliases @lune there), and Selene's Roblox library.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CACHE = ".luau-lsp";
export const ROBLOX_TYPES = path.join(CACHE, "globalTypes.d.luau");
const ROBLOX_VERSION = path.join(CACHE, "version");
const LUNE_TYPES = path.join(CACHE, "lune");

const run = (command: string, args: string[], cwd?: string) =>
	spawnSync(command, args, { cwd, encoding: "utf8", shell: process.platform === "win32" });

const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

/** The version a tool prints for `--version`, or "" when it isn't installed. */
function versionOf(tool: string): string {
	const probe = run(tool, ["--version"]);
	return probe.error === undefined ? (/\d+\.\d+\.\d+/.exec(probe.stdout ?? "")?.[0] ?? "") : "";
}

/** Fetches Roblox's types for the installed luau-lsp, once per version; returns a problem, if any. */
export async function robloxTypes(): Promise<string | undefined> {
	const version = versionOf("luau-lsp");
	if (version === "") return "luau-lsp isn't installed: run `mise install`.";
	if (read(ROBLOX_VERSION) === version && fs.existsSync(ROBLOX_TYPES)) return undefined;
	const url = `https://raw.githubusercontent.com/JohnnyMorganz/luau-lsp/${version}/scripts/globalTypes.None.d.luau`;
	let response: Response;
	try {
		response = await fetch(url);
	} catch (error) {
		const cause = (error as Error).cause;
		return `Couldn't fetch Roblox's types for luau-lsp ${version} (${cause instanceof Error ? cause.message : (error as Error).message}): it needs the network once per luau-lsp version.`;
	}
	if (!response.ok) return `Couldn't fetch Roblox's types for luau-lsp ${version} (${response.status}): ${url}`;
	fs.mkdirSync(CACHE, { recursive: true });
	fs.writeFileSync(ROBLOX_TYPES, await response.text());
	fs.writeFileSync(ROBLOX_VERSION, version);
	return undefined;
}

/**
 * Copies Lune's types where the alias points, once per Lune version; returns a problem, if any.
 * `lune setup` writes them to ~/.lune/.typedefs/<version>/, and an alias into the .luaurc where it
 * runs, so it runs in an empty folder.
 */
export function luneTypes(): string | undefined {
	const version = versionOf("lune");
	if (version === "" || read(path.join(LUNE_TYPES, "version")) === version) return undefined;
	const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "lune-setup-"));
	const setup = run("lune", ["setup"], scratch);
	fs.rmSync(scratch, { recursive: true, force: true });
	if (setup.status !== 0) return `lune setup: ${setup.error?.message ?? `${setup.stdout}${setup.stderr}`.trim()}`;
	fs.rmSync(LUNE_TYPES, { recursive: true, force: true });
	fs.cpSync(path.join(os.homedir(), ".lune", ".typedefs", version), LUNE_TYPES, { recursive: true });
	fs.writeFileSync(path.join(LUNE_TYPES, "version"), version);
	return undefined;
}

/**
 * Writes Selene's Roblox standard library (roblox.yml) once, so the lint runs offline afterwards, as in
 * a cloud session without the network; Selene would otherwise fetch it on its first run. A project
 * without a selene.toml has no Selene pinned here, and its own Rokit or Aftman shim must not answer.
 */
export function seleneLibrary() {
	if (!fs.existsSync("selene.toml") || fs.existsSync("roblox.yml")) return;
	const std = run("selene", ["generate-roblox-std"]);
	if (std.status !== 0) console.warn(`Couldn't write Selene's Roblox library (roblox.yml): ${std.stderr ?? ""}`.trim());
}
