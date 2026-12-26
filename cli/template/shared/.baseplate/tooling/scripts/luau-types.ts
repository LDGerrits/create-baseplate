import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { download, PAUSES } from "../lib/download.ts";
import { ENGINE_VERSION, READ_ONLY_PROPERTIES } from "../lib/engine-apis.ts";
import { spawnSync } from "../lib/spawn.ts";

const CACHE = ".luau-lsp";
export const ROBLOX_TYPES = path.join(CACHE, "globalTypes.d.luau");
const ROBLOX_VERSION = path.join(CACHE, "version");
const LUNE_TYPES = path.join(CACHE, "lune");

const run = (command: string, args: string[], cwd?: string) => spawnSync(command, args, { cwd, encoding: "utf8" });

/** What a file holds; nothing when it isn't there or can't be read, so it is fetched again. */
function read(file: string): string {
	try {
		return fs.readFileSync(file, "utf8");
	} catch {
		return "";
	}
}

function versionOf(tool: string): string {
	const probe = run(tool, ["--version"]);
	return probe.error === undefined ? (/\d+\.\d+\.\d+/.exec(probe.stdout ?? "")?.[0] ?? "") : "";
}

/** luau-lsp's types let a script set any property; with `read` before one, the new solver refuses it. */
export function markReadOnly(types: string): string {
	let readOnly: string[] = [];
	return types
		.split("\n")
		.map((line) => {
			const name = /^declare extern type (\w+)/.exec(line)?.[1];
			if (name !== undefined) readOnly = READ_ONLY_PROPERTIES[name]?.split(" ") ?? [];
			const property = /^\t(\w+): /.exec(line)?.[1];
			return property !== undefined && readOnly.includes(property) ? `\tread ${line.slice(1)}` : line;
		})
		.join("\n");
}

/**
 * Fetches Roblox's types for the installed luau-lsp; returns a problem, if any. Once per version on this
 * machine: the next game and each worktree copy them from the home folder, offline too.
 */
export async function robloxTypes(): Promise<string | undefined> {
	const version = versionOf("luau-lsp");
	if (version === "") return "luau-lsp isn't installed: run `mise install`.";
	const written = `${version} ${ENGINE_VERSION}`;
	if (read(ROBLOX_VERSION) === written && fs.existsSync(ROBLOX_TYPES)) return undefined;
	const fetched = path.join(os.homedir(), ".cache", "create-baseplate", `globalTypes-${version}.d.luau`);
	let types = read(fetched);
	if (types === "") {
		const url = `https://raw.githubusercontent.com/JohnnyMorganz/luau-lsp/${version}/scripts/globalTypes.None.d.luau`;
		let response: Response;
		try {
			response = await download(url);
		} catch (error) {
			// Of a host with several addresses, the cause has no message, only a code.
			const cause = (error as Error).cause as NodeJS.ErrnoException | undefined;
			return `Couldn't fetch Roblox's types for luau-lsp ${version} (${cause?.message || cause?.code || (error as Error).message}): it needs the network once per luau-lsp version.`;
		}
		if (!response.ok) return `Couldn't fetch Roblox's types for luau-lsp ${version} (${response.status}): ${url}`;
		types = await response.text();
		try {
			fs.mkdirSync(path.dirname(fetched), { recursive: true });
			fs.writeFileSync(`${fetched}.${process.pid}`, types);
			fs.renameSync(`${fetched}.${process.pid}`, fetched);
		} catch {
			// An agent's sandbox can keep the home folder closed.
		}
	}
	fs.mkdirSync(CACHE, { recursive: true });
	fs.writeFileSync(ROBLOX_TYPES, markReadOnly(types));
	fs.writeFileSync(ROBLOX_VERSION, written);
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
 * Selene downloads it with a single try, so this tries again after each pause.
 */
export async function seleneLibrary(pauses = PAUSES) {
	if (!fs.existsSync("selene.toml") || fs.existsSync("roblox.yml")) return;
	const write = () => run("selene", ["generate-roblox-std"]);
	let std = write();
	for (const wait of pauses) {
		if (std.status === 0 || std.error !== undefined) break;
		await pause(wait);
		std = write();
	}
	if (std.status !== 0) console.warn(`Couldn't write Selene's Roblox library (roblox.yml): ${std.stderr ?? ""}`.trim());
}
