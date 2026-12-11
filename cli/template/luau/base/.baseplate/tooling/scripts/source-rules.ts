import path from "node:path";

const PASCAL = /^(?:[A-Z][A-Za-z0-9]*|init)(?:\.[a-z]+)*\.luau?$/;

export function namingErrors(files: string[]): string[] {
	return files
		.filter((file) => !PASCAL.test(path.posix.basename(file)))
		.map((file) => {
			const [stem = "", ...rest] = path.posix.basename(file).split(".");
			const pascal = stem
				.split(/[-_]/)
				.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
				.join("");
			return `${file}: file names are PascalCase, since they're module names: ${[pascal, ...rest].join(".")}.`;
		});
}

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

const STARTS = /^\s*function\s+\w+[.:]start\s*\(|^\s*\w+\.start\s*=\s*function\b/m;

/** Services and controllers with a `start` that no script or module requires, so it never runs. */
export function unstartedErrors(files: string[], read: (file: string) => string): string[] {
	const code = (file: string) => read(file).replaceAll(/--.*$/gm, "");
	const others = files.filter((file) => !/\.(spec|story)\.luau$/.test(file));
	return others.flatMap((file) => {
		const stem = path.posix.basename(file, ".luau");
		const name = stem === "init" ? path.posix.basename(path.posix.dirname(file)) : stem;
		if (!/(Service|Controller)$/.test(name) || !STARTS.test(code(file)) || optedOut(read(file), "no-start")) return [];
		const required = new RegExp(`\\brequire\\s*\\([^\\n]*\\b${name}\\b`);
		if (others.some((other) => other !== file && required.test(code(other)))) return [];
		const side = /Controller$/.test(name) ? "client" : "server";
		return [
			`${file}: nothing requires ${name}, so its start never runs. Require it and call \`${name}.start()\` from a ${side} script beside it, as the add-feature skill shows. If something else starts it, say so at its top: \`-- no-start: <why>\`.`,
		];
	});
}

export function specErrors(files: string[], read: (file: string) => string): string[] {
	const present = new Set(files);
	return files
		.filter(
			(file) =>
				/Service\.luau$/.test(file) &&
				!present.has(file.replace(/\.luau$/, ".spec.luau")) &&
				!present.has(file.replace(/\.luau$/, ".engine.spec.luau")),
		)
		.filter((file) => !optedOut(read(file), "no-spec"))
		.map(
			(file) =>
				`${file}: a service has a spec beside it, ${path.posix.basename(file, ".luau")}.spec.luau (or .engine.spec.luau, for rules only the real engine runs), that tests its rules (see .agents/skills/write-tests/SKILL.md). If it only wires other code, say so at its top: \`-- no-spec: <why>\`.`,
		);
}

export function e2eErrors(
	files: string[],
	tests: string[],
	read: (file: string) => string,
	testFolder: (file: string) => string = () => "tests/e2e",
): string[] {
	const present = new Set(tests);
	return files.flatMap((file) => {
		const found = /(?:^|\/)(?:features\/([^/]+)\/shared|shared\/features\/([^/]+))\/[^/]+Network\.luau$/.exec(file);
		const feature = found?.[1] ?? found?.[2];
		if (
			feature === undefined ||
			optedOut(read(file), "no-e2e") ||
			!/\bRemo\.(ClientToServer|ServerAsync)\b/.test(read(file))
		) {
			return [];
		}
		const test = `${testFolder(file)}/${feature}.luau`;
		if (present.has(test)) return [];
		return [
			`${file}: the ${feature} feature's remotes have no end-to-end test: add ${test}, which sends each request a client sends through the real server (start from the harness in .agents/skills/write-tests/SKILL.md).`,
		];
	});
}

const NOT_COMPONENT = /(Controller|\.story|\.storybook|\.spec|\.server|\.client)\.luau$|(^|\/)App\.luau$/;

export function storyErrors(files: string[], read: (file: string) => string): string[] {
	const present = new Set(files);
	return files
		.filter((file) => /(^|\/)client\//.test(file) && file.endsWith(".luau") && !NOT_COMPONENT.test(file))
		.filter((file) => /\bcreateElement\(|\bVide\.create\b|\bcreate\s*\(?\s*"[A-Z]/.test(read(file)))
		.filter((file) => !present.has(file.replace(/\.luau$/, ".story.luau")) && !optedOut(read(file), "no-story"))
		.map(
			(file) =>
				`${file}: a component has a story beside it, ${path.posix.basename(file, ".luau")}.story.luau, which \`mise run ui\` renders (see .agents/skills/build-ui/SKILL.md). If the module draws nothing on its own, say so at its top: \`-- no-story: <why>\`.`,
		);
}

export function dataStoreErrors(file: string, source: string): string[] {
	if (file.endsWith(".engine.spec.luau")) return [];
	const lines = source.split("\n");
	return lines.flatMap((line, index) => {
		if (!/GetService\(\s*["']DataStoreService["']\s*\)/.test(line)) return [];
		if (optedOut(line, "datastore") || optedOut(lines[index - 1] ?? "", "datastore")) return [];
		return [
			`${file}:${index + 1}: player data goes through a data library (ProfileStore or Lapis), not DataStoreService by hand: saving by hand loses data when a player joins a second server or a write fails. For another store, such as a leaderboard's, say why on the line above: \`-- datastore: <why>\`.`,
		];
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
	"ukendio/jecs",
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
						`${file}:${index + 1}: a focused test keeps the others from running: remove it. To run one test, \`mise run test -- -t <name>\`.`,
					]
				: [],
		);
}
