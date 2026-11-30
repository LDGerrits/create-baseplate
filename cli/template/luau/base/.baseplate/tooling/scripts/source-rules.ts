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

const NOT_COMPONENT = /(Controller|\.story|\.storybook|\.spec|\.server|\.client|\/Start)\.luau$|(^|\/)app\//;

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

/**
 * Packages that hold state the whole game shares (a renderer, a store, an ECS world, the remotes):
 * two copies of one don't see each other's, which breaks the game in ways no type shows.
 */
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

/**
 * The entry scripts start every module named …Service in server/ and …Controller in client/, by
 * name (platform/loader): what a module named otherwise, or on the other side, misses.
 */
export function startErrors(file: string, side: string, names: string[], source: string): string[] {
	const name = names.at(-1) ?? "";
	if (names[0] === "app" || /\.(engine\.)?spec$|\.story$|\.storybook$/.test(name)) return [];
	if (name.endsWith("Service") && side !== "server") {
		return [
			`${file}: only a module in server/ named …Service starts as a service, so this one never starts. Move it to server/, or rename it.`,
		];
	}
	if (name.endsWith("Controller") && side !== "client") {
		return [
			`${file}: only a module in client/ named …Controller starts as a controller, so this one never starts. Move it to client/, or rename it.`,
		];
	}
	const suffix = side === "server" ? "Service" : side === "client" ? "Controller" : undefined;
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	if (
		suffix !== undefined &&
		!name.endsWith(suffix) &&
		new RegExp(`\\b${escaped}\\.start\\s*=|function\\s+${escaped}\\.start\\s*\\(`).test(source)
	) {
		return [
			`${file}: has a start function, but only modules named …${suffix} are started, so it never runs. Rename it to ${name}${suffix}, or have the ${suffix.toLowerCase()} that uses it call it.`,
		];
	}
	return [];
}
