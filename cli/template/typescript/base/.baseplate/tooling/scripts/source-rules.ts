import path from "node:path";
import { typescriptCode } from "../lib/code.ts";

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z]+)*\.tsx?$/;

export function namingErrors(files: string[]): string[] {
	return files
		.filter((file) => !KEBAB.test(path.posix.basename(file)))
		.map((file) => {
			const name = path.posix.basename(file);
			const kebab = name
				.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
				.replace(/_/g, "-")
				.toLowerCase();
			return `${file}: file names are kebab-case: ${kebab}.`;
		});
}

const BARE_DISABLE = /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b(?![^\n]*\s--\s+\S)/;

export function disableErrors(file: string, source: string): string[] {
	return source
		.split("\n")
		.flatMap((line, index) =>
			BARE_DISABLE.test(line)
				? [
						`${file}:${index + 1}: say why the rule is wrong here, after the rules: \`// eslint-disable-next-line <rule> -- <why>\`.`,
					]
				: [],
		);
}

const optedOut = (source: string, marker: string) => new RegExp(`//\\s*${marker}:\\s*\\S`).test(source);

const LIFECYCLE = new Set(["constructor", "onInit", "onStart", "onTick", "onPhysics", "onRender"]);

/** The bodies of the classes `code` declares. */
function classBodies(code: string): string[] {
	return [...code.matchAll(/\bclass\s+\w+[^{]*\{/g)].map((found) => {
		const open = (found.index ?? 0) + found[0].length - 1;
		let depth = 0;
		for (let i = open; i < code.length; i++) {
			if (code[i] === "{") depth++;
			else if (code[i] === "}" && --depth === 0) return code.slice(open + 1, i);
		}
		return code.slice(open + 1);
	});
}

/** Whether a class in `source` has a method others call: one that is neither private nor protected, nor one of Flamework's lifecycle hooks. */
export function hasPublicMethod(source: string): boolean {
	return classBodies(typescriptCode(source)).some((body) =>
		[...body.matchAll(/^\t(?:public\s+|static\s+|async\s+)*(\w+)\s*(?:<[^>\n]*>)?\s*\(/gm)].some(
			([, name]) => !LIFECYCLE.has(name ?? ""),
		),
	);
}

const DATA_STORE = /\bfrom\s*["']@rbxts\/(?:lapis|profile-store)["']/;

export function specErrors(files: string[], read: (file: string) => string): string[] {
	const present = new Set(files);
	return files
		.filter(
			(file) =>
				file.endsWith("-service.ts") &&
				!present.has(file.replace(/\.ts$/, ".spec.ts")) &&
				!present.has(file.replace(/\.ts$/, ".engine.spec.ts")),
		)
		.filter((file) => {
			const source = read(file);
			return hasPublicMethod(source) && !DATA_STORE.test(source) && !optedOut(source, "no-spec");
		})
		.map(
			(file) =>
				`${file}: a service with a public method has a spec beside it, ${path.posix.basename(file, ".ts")}.spec.ts (or .engine.spec.ts, for rules only the real engine runs), that tests its rules (see .agents/skills/write-tests/SKILL.md). If the method only wires other code, say so at the file's top: \`// no-spec: <why>\`.`,
		);
}

export function clientSends(network: string): boolean {
	if (/\bNetworking\.createFunction\b/.test(network)) return true;
	const sent = /\bNetworking\.createEvent\s*<\s*(\w+|\{)/.exec(network)?.[1];
	if (sent === undefined) return false;
	const body =
		sent === "{"
			? network.slice(network.indexOf("{", network.indexOf("createEvent")))
			: (new RegExp(`(?:interface|type)\\s+${sent}\\b[^{;\\n]*\\{([^}]*)\\}`).exec(network)?.[1] ?? "x");
	return /\w+\s*[(:]/.test(body.slice(0, body.indexOf("}") === -1 ? undefined : body.indexOf("}") + 1));
}

export function e2eErrors(
	files: string[],
	tests: string[],
	read: (file: string) => string,
	testFolder: (file: string) => string = () => "tests/e2e",
): string[] {
	const present = new Set(tests);
	return files.flatMap((file) => {
		const found = /(?:^|\/)(?:features\/([^/]+)\/shared|shared\/features\/([^/]+))\/[^/]+-network\.ts$/.exec(file);
		const feature = found?.[1] ?? found?.[2];
		if (feature === undefined || optedOut(read(file), "no-e2e") || !clientSends(read(file))) return [];
		const test = `${testFolder(file)}/${feature}.luau`;
		if (present.has(test)) return [];
		return [
			`${file}: the ${feature} feature's remotes have no end-to-end test: add ${test}, which sends each request a client sends through the real server (start from the harness in .agents/skills/write-tests/SKILL.md).`,
		];
	});
}

const DRAWN = /(?<![\w$.)\]])<(?!(?:screengui|billboardgui|surfacegui)\b)[a-z]\w*[\s/>]/;

/** Whether `source` draws something of its own: an instance besides a ScreenGui-like container, which a story can't show. */
export const draws = (source: string) => DRAWN.test(typescriptCode(source));

export function storyErrors(files: string[], read: (file: string) => string): string[] {
	const present = new Set(files);
	return files
		.filter(
			(file) =>
				file.endsWith(".tsx") && !/\.(story|spec)\.tsx$|-controller\.tsx$|(^|\/)(app|runtime\.client)\.tsx$/.test(file),
		)
		.filter((file) => !present.has(file.replace(/\.tsx$/, ".story.tsx")))
		.filter((file) => draws(read(file)) && !optedOut(read(file), "no-story"))
		.map(
			(file) =>
				`${file}: a component that draws has a story beside it, ${path.posix.basename(file, ".tsx")}.story.tsx, which \`mise run ui\` renders (see .agents/skills/build-ui/SKILL.md). If a story can't show it, say so at its top: \`// no-story: <why>\`.`,
		);
}

/** The scopes the project's package mounts are of: `node_modules/@rbxts`, as the model lists them, gives `@rbxts`. */
export function mountedScopes(packagePaths: string[]): Set<string> {
	return new Set(packagePaths.flatMap((mounted) => /^node_modules\/(@[\w.-]+)$/.exec(mounted)?.[1] ?? []));
}

/**
 * Runtime packages that won't run in Roblox: a package runs only from a scope the project files
 * mount, as they do `@rbxts` and `@flamework`.
 */
export function packageErrors(packageJson: string, mounted: Set<string>, projectFile = "default.rogen.json"): string[] {
	const { dependencies = {} } = JSON.parse(packageJson) as { dependencies?: Record<string, string> };
	return Object.keys(dependencies)
		.filter((name) => !mounted.has(name.split("/")[0] ?? ""))
		.map((name) =>
			name.startsWith("@")
				? `package.json: ${name} is from a scope the game doesn't mount. If it's a roblox-ts package, mount ${name.split("/")[0]} under ReplicatedStorage.rbxts_include.node_modules in ${projectFile} and add it to typeRoots in tsconfig.json, like @rbxts; if it's a build tool, move it to devDependencies (pnpm add -D).`
				: `package.json: ${name} is a plain npm package, which doesn't run in Roblox. Use an @rbxts package, or move a build tool to devDependencies (pnpm add -D).`,
		);
}

/**
 * Packages that hold state the whole game shares (a renderer, a store, an ECS world, Flamework's
 * registry): two copies of one don't see each other's, which breaks the game in ways no type shows.
 */
const ONE_COPY = new Set([
	"@rbxts/react",
	"@rbxts/react-roblox",
	"@rbxts/ripple",
	"@rbxts/vide",
	"@rbxts/charm",
	"@rbxts/reflex",
	"@rbxts/jecs",
	"@flamework/core",
	"@flamework/networking",
	"@flamework/components",
]);

export function duplicateErrors(lockfile: string): string[] {
	const versions = new Map<string, Set<string>>();
	for (const [, name = "", version = ""] of lockfile.matchAll(
		/^ {2}'?(@(?:rbxts|rbxts-js|flamework)\/[^@'\s]+)@([^('\s:]+)/gm,
	)) {
		versions.set(name, (versions.get(name) ?? new Set()).add(version));
	}
	return [...versions]
		.filter(([name, found]) => found.size > 1 && ONE_COPY.has(name))
		.map(
			([name, found]) =>
				`pnpm-lock.yaml: ${name} is installed in versions ${[...found].sort().join(" and ")}, so the game would load two copies that don't share state. Pin the version the other packages need (\`pnpm why ${name}\` shows who needs which).`,
		);
}

/**
 * Where the entry scripts' `Flamework.addPathsGlob` finds each kind of class, by its file's name: in a
 * `server/` or `client/` folder (`src/**\/server/*-service.ts`), or, in the Rojo layout, anywhere in the
 * folder of its side (`src/server/**\/*-service.ts`).
 */
const STARTED: Record<string, { file: RegExp; whole: RegExp; where: string }> = {
	Service: {
		file: /\/server\/[^/]+-service\.ts$/,
		whole: /(?:^|\/)server\/(?:[^/]+\/)*[^/]+-service\.ts$/,
		where: "a server/ file named <name>-service.ts",
	},
	Controller: {
		file: /\/client\/[^/]+-controller\.tsx?$/,
		whole: /(?:^|\/)client\/(?:[^/]+\/)*[^/]+-controller\.tsx?$/,
		where: "a client/ file named <name>-controller.ts (or .tsx)",
	},
	Component: {
		file: /\/(server|client)\/[^/]+-component\.ts$/,
		whole: /(?:^|\/)(server|client)\/(?:[^/]+\/)*[^/]+-component\.ts$/,
		where: "a server/ or client/ file named <name>-component.ts",
	},
};

/** A Flamework class the entry scripts won't find, because its file's name or folder doesn't match. */
export function startErrors(file: string, source: string, sidesFirst = false): string[] {
	const code = typescriptCode(source);
	const kind = /^\s*@(Service|Controller|Component)\s*\(/m.exec(code)?.[1];
	const started = kind === undefined ? undefined : STARTED[kind];
	if (started === undefined || (sidesFirst ? started.whole : started.file).test(file)) return [];
	return [
		`${file}: the entry scripts start each @${kind} in ${started.where}, so Flamework never starts this one. Move or rename the file.`,
	];
}
