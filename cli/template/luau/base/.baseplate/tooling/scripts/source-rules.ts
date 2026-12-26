import { luauCode } from "../lib/code.ts";
import { deprecatedClasses } from "../lib/deprecated-classes.ts";

const REASON = /--\s*\S/;

export function silencedErrors(file: string, source: string): string[] {
	return source.split("\n").flatMap((line, index) => {
		const at = `${file}:${index + 1}`;
		const allow = /--\s*selene:\s*allow\([^)]*\)(.*)$/.exec(line);
		if (allow !== null && !REASON.test(allow[1] ?? "")) {
			return [`${at}: say why Selene is wrong here, after the allow: \`-- selene: allow(<lint>) -- <why>\`.`];
		}
		const cast = /::\s*any\b(.*)$/.exec(line);
		if (cast !== null && !line.trimStart().startsWith("--") && !REASON.test(cast[1] ?? "")) {
			return [
				`${at}: \`:: any\` turns the type checker off: fix the type, or say why it can't be typed: \`:: any -- <why>\`.`,
			];
		}
		return [];
	});
}

const optedOut = (source: string, marker: string) => new RegExp(`--\\s*${marker}:\\s*\\S`).test(source);

export function uncheckedErrors(file: string, source: string): string[] {
	const lines = source.split("\n");
	return lines.flatMap((line, index) => {
		const mode = /^\s*--!(nocheck|nonstrict)\b/.exec(line)?.[1];
		if (mode === undefined || optedOut(lines[index - 1] ?? "", "nocheck")) return [];
		return [
			`${file}:${index + 1}: \`--!${mode}\` turns the type checker down for this file: remove it and fix the types, or say why it can't be checked on the line above: \`-- nocheck: <why>\`.`,
		];
	});
}

/** `text` is the .luaurc's, or undefined when there is none. Only the root one has to be there. */
export function strictModeErrors(file: string, text: string | undefined): string[] {
	const mode = /"languageMode"\s*:\s*"(\w+)"/.exec(text ?? "")?.[1];
	if (mode === "strict" || (mode === undefined && file !== ".luaurc")) return [];
	return [
		`${file}: the game's code is type-checked in strict mode: set \`"languageMode": "strict"\` and fix the types.`,
	];
}

export function dataStoreErrors(file: string, source: string, library = "a data library"): string[] {
	if (file.endsWith(".engine.spec.luau")) return [];
	const lines = source.split("\n");
	return lines.flatMap((line, index) => {
		if (!/GetService\(\s*["']DataStoreService["']\s*\)/.test(line)) return [];
		if (optedOut(line, "datastore") || optedOut(lines[index - 1] ?? "", "datastore")) return [];
		return [
			`${file}:${index + 1}: player data goes through ${library}, not DataStoreService by hand: saving by hand loses data when a player joins a second server or a write fails. For another store, such as a leaderboard's, say why on the line above: \`-- datastore: <why>\`.`,
		];
	});
}

const DEPRECATED = deprecatedClasses("say why on the line above: `-- deprecated: <why>`");

export function deprecatedErrors(file: string, source: string): string[] {
	const lines = source.split("\n");
	return luauCode(source)
		.split("\n")
		.flatMap((line, index) => {
			if (optedOut(lines[index] ?? "", "deprecated") || optedOut(lines[index - 1] ?? "", "deprecated")) return [];
			return [...line.matchAll(/\bInstance\s*\.\s*new\s*\(?\s*["'](\w+)["']/g)].flatMap(([, name = ""]) => {
				const message = DEPRECATED.get(name);
				return message === undefined ? [] : [`${file}:${index + 1}: ${message}`];
			});
		});
}

const ONE_COPY = new Set([
	"jsdotlua/react",
	"jsdotlua/react-roblox",
	"littensy/ripple",
	"littensy/react-ripple",
	"littensy/charm",
	"littensy/reflex",
	"littensy/remo",
	"centau/vide",
]);

export function duplicateErrors(lockfile: string): string[] {
	const versions = new Map<string, Set<string>>();
	for (const [, name = "", version = ""] of lockfile.matchAll(/name = "([^"]+)"\s*\nversion = "([^"]+)"/g)) {
		versions.set(name, (versions.get(name) ?? new Set()).add(version));
	}
	return [...versions]
		.filter(([name, found]) => found.size > 1 && ONE_COPY.has(name))
		.map(
			([name, found]) =>
				`wally.lock: ${name} is installed in versions ${[...found].sort().join(" and ")}, so the game would load two copies that don't share state. Pin the version the other packages need in wally.toml.`,
		);
}

export function focusedErrors(file: string, source: string): string[] {
	if (!/\.spec\.luau$/.test(file)) return [];
	return source
		.split("\n")
		.flatMap((line, index) =>
			/\b(?:it|test|describe)\.only\b|\bf(?:it|describe)\s*\(/.test(line) && !line.trimStart().startsWith("--")
				? [
						`${file}:${index + 1}: a focused test keeps the others from running: remove it. To run one test, \`mise run test -t <name>\`.`,
					]
				: [],
		);
}
