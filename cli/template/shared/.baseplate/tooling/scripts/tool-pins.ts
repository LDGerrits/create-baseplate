// The project's tools are mise's (mise.toml, locked with checksums in mise.lock), and a Rokit,
// Aftman or Foreman file may pin them too, for whoever runs those. check-pins.ts, a step of
// `mise run check`, fails when the two pin a tool at different versions, and when mise.toml pins a
// tool Baseplate's tooling runs at another version than kit-tools.json, which create-baseplate writes
// with the tooling. create-baseplate reads the same files with this module.
import fs from "node:fs";
import path from "node:path";
import { MANAGER_FILES } from "../hooks/game.ts";

export interface Pin {
	/** The binary's name, as the manager's file calls it. */
	name: string;
	/** `owner/repo` on GitHub. */
	repo: string;
	version: string;
}

const unquote = (text: string) => text.trim().replace(/^"(.*)"$|^'(.*)'$/, "$1$2");

/** The lines of a TOML file's `[tools]` table. */
function toolLines(toml: string): string[] {
	const lines: string[] = [];
	let inTools = false;
	for (const raw of toml.split(/\r?\n/)) {
		const line = raw.replace(/\s+#.*$/, "").trim();
		if (/^\[.*\]$/.test(line)) inTools = line === "[tools]";
		else if (inTools && line !== "" && !line.startsWith("#")) lines.push(line);
	}
	return lines;
}

// Foreman takes a semver requirement (`=1.2.3`, `^1.2`); mise takes a version or its prefix, so a
// range such as `>=7, <8` has no mise pin.
const version = (requirement: string): string | undefined => {
	const plain = requirement.trim().replace(/^[=^~]?v?/, "");
	return /^\d+(\.\d+)*([-+][\w.-]+)?$/.test(plain) ? plain : undefined;
};

export interface Pins {
	pins: Pin[];
	/** Each tool whose pin has no mise equivalent (a GitLab source, a version range), and why. */
	skipped: string[];
}

/**
 * The pins in a Rokit or Aftman file (`rojo = "rojo-rbx/rojo@7.4.4"`) or a Foreman file
 * (`rojo = { source = "rojo-rbx/rojo", version = "=7.4.4" }`, `github` for `source` in old ones).
 */
export function parsePins(toml: string): Pins {
	const pins: Pin[] = [];
	const skipped: string[] = [];
	const add = (name: string, repo: string | undefined, wanted: string | undefined) => {
		const pinned = wanted === undefined ? undefined : version(wanted);
		if (repo === undefined) skipped.push(`${name}: not from GitHub`);
		else if (pinned === undefined) skipped.push(`${name}: "${wanted ?? ""}" isn't one version`);
		else pins.push({ name, repo, version: pinned });
	};
	for (const line of toolLines(toml)) {
		const [key = "", ...rest] = line.split("=");
		const name = unquote(key);
		const value = rest.join("=").trim();
		const table = /^\{(.*)\}$/.exec(value);
		if (table !== null) {
			const field = (field: string) => new RegExp(`\\b${field}\\s*=\\s*"([^"]*)"`).exec(table[1] ?? "")?.[1];
			add(name, field("source") ?? field("github"), field("version"));
			continue;
		}
		const spec = /^([\w.-]+\/[\w.-]+)@(.+)$/.exec(unquote(value));
		add(name, spec?.[1], spec?.[2] ?? unquote(value));
	}
	return { pins, skipped };
}

/** The first tool manager's file in `dir` and its pins, if it has one. */
export function managerPins(dir: string): ({ file: string } & Pins) | undefined {
	for (const file of MANAGER_FILES) {
		const at = path.join(dir, file);
		if (fs.existsSync(at)) return { file, ...parsePins(fs.readFileSync(at, "utf8")) };
	}
	return undefined;
}

/** A mise.toml's GitHub-hosted tools by `owner/repo`, lower-cased, with their versions. */
export function misePins(mise: string): Map<string, string> {
	const pins = new Map<string, string>();
	for (const line of toolLines(mise)) {
		const match = /^"(?:github|aqua|ubi):([\w.-]+\/[\w.-]+)"\s*=\s*(?:"([^"]+)"|\{.*\bversion\s*=\s*"([^"]+)")/.exec(
			line,
		);
		const pinned = match?.[2] ?? match?.[3];
		if (match?.[1] !== undefined && pinned !== undefined) pins.set(match[1].toLowerCase(), pinned);
	}
	return pins;
}

/** A mise.toml's tools by their name there (`"github:rojo-rbx/rojo"`), with their versions. */
export function miseVersions(mise: string): Map<string, string> {
	const pins = new Map<string, string>();
	for (const line of toolLines(mise)) {
		const match = /^(?:"([^"]+)"|([\w:.-]+))\s*=\s*(?:"([^"]+)"|\{.*\bversion\s*=\s*"([^"]+)")/.exec(line);
		const name = match?.[1] ?? match?.[2];
		const pinned = match?.[3] ?? match?.[4];
		if (name !== undefined && pinned !== undefined) pins.set(name, pinned);
	}
	return pins;
}

/** Where the tooling lists the versions of the tools it runs, for the game's create-baseplate version. */
export const KIT_TOOLS_FILE = ".baseplate/tooling/kit-tools.json";

/**
 * The tools Baseplate's tooling runs that mise.toml pins at another version than the one the tooling
 * was built for (`kitTools`, from kit-tools.json), each with both versions.
 */
export function kitToolDrift(
	kitTools: Record<string, string>,
	mise: string,
): { name: string; pinned: string; built: string }[] {
	const pinned = miseVersions(mise);
	return Object.entries(kitTools).flatMap(([name, built]) => {
		const there = pinned.get(name);
		return there === undefined || there === built ? [] : [{ name, pinned: there, built }];
	});
}

type Read = (file: string) => string | undefined;
const readFile: Read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);

/**
 * The tools the tooling runs, with the versions it was built for, in the game at `root`; undefined in a project
 * that existed before Baseplate, which keeps its own pins, or where the tooling lists none.
 */
export function kitToolsOf(root: string, read: Read = readFile): Record<string, string> | undefined {
	const listed = read(path.join(root, KIT_TOOLS_FILE));
	const record = read(path.join(root, ".baseplate", "project.json"));
	if (listed === undefined || (record !== undefined && /"adopted"\s*:\s*"(agents|tools)"/.test(record)))
		return undefined;
	return JSON.parse(listed) as Record<string, string>;
}

/** The tools the tooling runs that the game at `root` pins at another version than the tooling's. */
export function kitToolsDriftIn(root: string, read: Read = readFile): ReturnType<typeof kitToolDrift> | undefined {
	const kitTools = kitToolsOf(root, read);
	return kitTools === undefined ? undefined : kitToolDrift(kitTools, read(path.join(root, "mise.toml")) ?? "");
}

/** How a tool the tooling runs moves to another version. */
export const KIT_TOOLS_MOVE =
	"Baseplate moves it with its tooling when the game moves to a newer create-baseplate: `pnpm dlx create-baseplate@latest upgrade`";

/** How to bring a tool the tooling runs back to the tooling's version, and how it moves on. */
export const KIT_TOOLS_FIX = `set it back in mise.toml (then \`mise lock\`); ${KIT_TOOLS_MOVE}`;

/** A drifted pin, said for a person. */
export const kitToolPinned = ({ name, pinned, built }: { name: string; pinned: string; built: string }) =>
	`mise.toml pins ${name} at ${pinned}, but Baseplate's tooling runs it at ${built} and may not work with another version`;

/** What's wrong with the pins of the tools the tooling runs, in the game at `root`, with the fix. */
export const kitToolProblems = (root: string): string[] =>
	(kitToolsDriftIn(root) ?? []).map((drift) => `${kitToolPinned(drift)}: ${KIT_TOOLS_FIX}.`);

/** Where the manager's file and mise.toml pin a tool differently, or mise.toml lacks it. */
export function pinDrift(managerFile: string, pins: Pin[], mise: string): string[] {
	const pinned = misePins(mise);
	return pins.flatMap((pin) => {
		const there = pinned.get(pin.repo.toLowerCase());
		if (there === undefined)
			return [
				`${managerFile} pins ${pin.name} (${pin.repo}), which mise.toml doesn't: add "github:${pin.repo}" = "${pin.version}" to its [tools], then \`mise lock\`.`,
			];
		if (there !== pin.version)
			return [
				`${managerFile} pins ${pin.name} at ${pin.version}, mise.toml at ${there}: give both the same version (then \`mise lock\`).`,
			];
		return [];
	});
}
