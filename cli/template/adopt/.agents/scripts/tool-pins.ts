// The project's tools are mise's (mise.toml, locked with checksums in mise.lock), and a Rokit,
// Aftman or Foreman file may pin them too, for whoever runs those. check-pins.ts, a step of
// `mise run check`, fails when the two pin a tool at different versions. create-baseplate reads the
// same files with this module when it adds Baseplate to the project.
import fs from "node:fs";
import path from "node:path";

/** The tool managers whose files a project may keep, in the order they are read. */
export const MANAGER_FILES = ["rokit.toml", "aftman.toml", "foreman.toml"] as const;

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
