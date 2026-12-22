import fs from "node:fs";
import path from "node:path";
import { type PackageManager, packageManagerOf } from "../../../template/shared/.baseplate/tooling/lib/game.ts";
import { managerPins, type Pins } from "../../../template/shared/.baseplate/tooling/lib/tool-pins.ts";
import { readRecord } from "../game/origin.ts";

export interface ExistingProject {
	language: "luau" | "typescript";
	projectFile: string | undefined;
	manager: ({ file: string } & Pins) | undefined;
	fromPlace: string | undefined;
	name: string | undefined;
	adopted: "agents" | "tools" | undefined;
	packageProblem: string | undefined;
	mise: boolean;
	places: string[];
	compiler: boolean;
	node: NodeSide | undefined;
}

interface NodeSide {
	manager: PackageManager;
	managerVersion: string | undefined;
	eslintProblem: string | undefined;
	biome: boolean;
}

/** ESLint 9 and later read only eslint.config.*, and earlier ones .eslintrc* (create-roblox-ts writes an .eslintrc beside ESLint 10). */
export function eslintProblem(range: string | undefined, files: string[]): string | undefined {
	const major = Number(/\d+/.exec(range ?? "")?.[0] ?? "0");
	const flat = files.some((file) => /^eslint\.config\.[cm]?[jt]s$/.test(file));
	const legacy = files.some((file) => /^\.eslintrc(\.(c?js|json|ya?ml))?$/.test(file));
	if (major < 9 || flat || !legacy) return undefined;
	return `ESLint ${major} reads only eslint.config.*, and the project has an .eslintrc, so ESLint fails as it is set up. Migrate it (\`npx @eslint/migrate-config <its .eslintrc>\`), and the check lints with it.`;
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
	const record = readRecord(dir);
	const adopted = record?.adopted;
	const deps = Object.keys({ ...pkg?.dependencies, ...pkg?.devDependencies });
	const typescript = deps.some((name) => name === "roblox-ts" || name.startsWith("@rbxts/"));
	const places = files.filter((file) => /\.rbxlx?$/.test(file));
	const marks = projectFile !== undefined || manager !== undefined || files.includes("wally.toml") || typescript;
	if (!marks && places.length === 0) return undefined;
	const detected = packageManagerOf(dir, pkg?.packageManager);
	const managerVersion = detected.version;
	// Nothing names a manager: npm, as `npm install` is what such a project's owner runs. Adopt's first
	// install then writes npm's lockfile, which the tooling reads from then on.
	const packageManager = detected.lockfile === undefined && managerVersion === undefined ? "npm" : detected.manager;
	const node: NodeSide | undefined =
		pkg === undefined
			? undefined
			: {
					manager: packageManager,
					managerVersion,
					eslintProblem: eslintProblem({ ...pkg.dependencies, ...pkg.devDependencies }.eslint, files),
					biome: deps.includes("@biomejs/biome"),
				};
	return {
		language: typescript ? "typescript" : "luau",
		projectFile,
		manager,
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
