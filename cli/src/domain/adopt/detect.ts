import fs from "node:fs";
import path from "node:path";
import { managerPins, type Pins } from "../../../template/shared/.baseplate/tooling/lib/tool-pins.ts";
import { readRecord } from "../game/origin.ts";

export interface ExistingProject {
	language: "luau" | "typescript";
	projectFile: string | undefined;
	manager: ({ file: string } & Pins) | undefined;
	wally: boolean;
	stylua: string | undefined;
	selene: boolean;
	sources: string[];
	fromPlace: string | undefined;
	name: string | undefined;
	adopted: "agents" | "tools" | undefined;
	packageProblem: string | undefined;
	mise: boolean;
	places: string[];
	compiler: boolean;
	node: NodeSide | undefined;
}

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

export interface NodeSide {
	manager: PackageManager;
	managerVersion: string | undefined;
	eslint: boolean;
	eslintMajor: number | undefined;
	eslintProblem: string | undefined;
	prettier: boolean;
	biome: boolean;
}

/** ESLint 9 and later read only eslint.config.*, and earlier ones .eslintrc* (create-roblox-ts writes an .eslintrc beside ESLint 10). */
export function eslintSetup(
	range: string | undefined,
	files: string[],
): { ok: boolean; problem: string | undefined; major: number | undefined } {
	if (range === undefined) return { ok: false, problem: undefined, major: undefined };
	const flat = files.some((file) => /^eslint\.config\.[cm]?[jt]s$/.test(file));
	const legacy = files.some((file) => /^\.eslintrc(\.(c?js|json|ya?ml))?$/.test(file));
	const major = Number(/\d+/.exec(range)?.[0] ?? "0");
	if (major >= 9 ? flat : legacy || flat) return { ok: true, problem: undefined, major };
	if (major >= 9 && legacy) {
		return {
			ok: false,
			major,
			problem: `ESLint ${major} reads only eslint.config.*, and the project has an .eslintrc, so ESLint fails as it is set up. Migrate it (\`npx @eslint/migrate-config <its .eslintrc>\`), and the check lints with it.`,
		};
	}
	return { ok: false, problem: undefined, major };
}

const LOCKFILES: [string, PackageManager][] = [
	["pnpm-lock.yaml", "pnpm"],
	["yarn.lock", "yarn"],
	["bun.lock", "bun"],
	["bun.lockb", "bun"],
	["package-lock.json", "npm"],
];

export function packageManagerOf(
	field: unknown,
	files: string[],
): { manager: PackageManager; version: string | undefined } {
	const named = typeof field === "string" ? /^(pnpm|npm|yarn|bun)@(\d[^+\s]*)/.exec(field) : null;
	if (named?.[1] !== undefined) return { manager: named[1] as PackageManager, version: named[2] };
	return { manager: LOCKFILES.find(([file]) => files.includes(file))?.[1] ?? "npm", version: undefined };
}

const PACKAGES = new Set(["Packages", "ServerPackages", "DevPackages", "node_modules", "include", "out", "build"]);

const readJson = (file: string): unknown => {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
};

export function mappedSources(project: unknown, dir: string): string[] {
	const found = new Set<string>();
	const visit = (node: unknown) => {
		if (typeof node !== "object" || node === null) return;
		for (const [key, value] of Object.entries(node)) {
			if (key === "$path" && typeof value === "string") {
				const top = value.replace(/^\.\//, "").split(/[/\\]/)[0] ?? "";
				const stat = fs.statSync(path.join(dir, top), { throwIfNoEntry: false });
				const code = stat?.isDirectory() === true || (stat?.isFile() === true && /\.luau?$/.test(top));
				if (top !== "" && top !== ".." && !PACKAGES.has(top) && code) {
					found.add(top);
				}
			} else visit(value);
		}
	};
	visit(project);
	return [...found].sort();
}

export function detectProject(dir: string): ExistingProject | undefined {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return undefined;
	const files = fs.readdirSync(dir);
	const projects = files
		.filter((file) => file.endsWith(".project.json") && !/^baseplate\.(game|test)\.project\.json$/.test(file))
		.sort();
	const projectFile = projects.includes("default.project.json") ? "default.project.json" : projects[0];
	const manager = managerPins(dir);
	let pkg:
		| {
				name?: unknown;
				packageManager?: unknown;
				dependencies?: Record<string, string>;
				devDependencies?: Record<string, string>;
		  }
		| undefined;
	let packageProblem: string | undefined;
	if (files.includes("package.json")) {
		try {
			pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
		} catch (error) {
			packageProblem = `package.json can't be read (${error instanceof Error ? error.message : String(error)}): fix it first.`;
		}
	}
	const record = readRecord(dir)?.record;
	const adopted = record?.adopted;
	const deps = Object.keys({ ...pkg?.dependencies, ...pkg?.devDependencies });
	const typescript = deps.some((name) => name === "roblox-ts" || name.startsWith("@rbxts/"));
	const places = files.filter((file) => /\.rbxlx?$/.test(file));
	const wally = files.includes("wally.toml");
	if (projectFile === undefined && manager === undefined && !wally && !typescript && places.length === 0) {
		return undefined;
	}
	const project = projectFile === undefined ? undefined : readJson(path.join(dir, projectFile));
	const { manager: packageManager, version: managerVersion } = packageManagerOf(pkg?.packageManager, files);
	const eslint = eslintSetup({ ...pkg?.dependencies, ...pkg?.devDependencies }.eslint, files);
	const node: NodeSide | undefined =
		pkg === undefined
			? undefined
			: {
					manager: packageManager,
					managerVersion,
					eslint: eslint.ok,
					eslintMajor: eslint.major,
					eslintProblem: eslint.problem,
					prettier: deps.includes("prettier"),
					biome: deps.includes("@biomejs/biome"),
				};
	// roblox-ts compiles src/ into out/, which the project file maps.
	const tsSources = fs.existsSync(path.join(dir, "src")) ? ["src"] : [];
	return {
		language: typescript ? "typescript" : "luau",
		projectFile,
		manager,
		wally,
		stylua: ["stylua.toml", ".stylua.toml"].find((file) => files.includes(file)),
		selene: files.includes("selene.toml"),
		sources: typescript ? tsSources : mappedSources(project, dir),
		name: typeof pkg?.name === "string" && pkg.name !== "" ? pkg.name : undefined,
		adopted: adopted === "agents" || adopted === "tools" ? adopted : undefined,
		fromPlace: typeof record?.place === "string" ? record.place : undefined,
		packageProblem,
		mise: files.includes("mise.toml") || files.includes(".mise.toml"),
		places,
		node,
		compiler: deps.includes("roblox-ts"),
	};
}
