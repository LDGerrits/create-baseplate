import { typescriptCode } from "../lib/code.ts";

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

export function mountedScopes(packagePaths: string[]): Set<string> {
	return new Set(packagePaths.flatMap((mounted) => /^node_modules\/(@[\w.-]+)$/.exec(mounted)?.[1] ?? []));
}

export function packageErrors(
	packageJson: string,
	mounted: Set<string>,
	projectFile = "default.project.json",
): string[] {
	const { dependencies = {} } = JSON.parse(packageJson) as { dependencies?: Record<string, string> };
	return Object.keys(dependencies)
		.filter((name) => !mounted.has(name.split("/")[0] ?? ""))
		.map((name) =>
			name.startsWith("@")
				? `package.json: ${name} is from a scope the game doesn't mount. If it's a roblox-ts package, mount ${name.split("/")[0]} under ReplicatedStorage.rbxts_include.node_modules in ${projectFile} and add it to typeRoots in tsconfig.json, like @rbxts; if it's a build tool, move it to devDependencies (pnpm add -D).`
				: `package.json: ${name} is a plain npm package, which doesn't run in Roblox. Use an @rbxts package, or move a build tool to devDependencies (pnpm add -D).`,
		);
}

const ONE_COPY = new Set([
	"@rbxts/react",
	"@rbxts/react-roblox",
	"@rbxts/ripple",
	"@rbxts/vide",
	"@rbxts/charm",
	"@rbxts/reflex",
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

const STARTED: Record<string, { file: RegExp; where: string }> = {
	Service: {
		file: /(?:^|\/)server\/(?:[^/]+\/)*[^/]+-service\.ts$/,
		where: "a server/ file named <name>-service.ts",
	},
	Controller: {
		file: /(?:^|\/)client\/(?:[^/]+\/)*[^/]+-controller\.tsx?$/,
		where: "a client/ file named <name>-controller.ts (or .tsx)",
	},
	Component: {
		file: /(?:^|\/)(server|client)\/(?:[^/]+\/)*[^/]+-component\.ts$/,
		where: "a server/ or client/ file named <name>-component.ts",
	},
};

export function startErrors(file: string, source: string): string[] {
	const code = typescriptCode(source);
	const kind = /^\s*@(Service|Controller|Component)\s*\(/m.exec(code)?.[1];
	const started = kind === undefined ? undefined : STARTED[kind];
	if (started === undefined || started.file.test(file)) return [];
	return [
		`${file}: the entry scripts start each @${kind} in ${started.where}, so Flamework never starts this one. Move or rename the file.`,
	];
}
