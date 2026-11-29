import fs from "node:fs";
import path from "node:path";
import { managerPins, type Pins } from "../../../template/luau/adopt/.agents/scripts/tool-pins.ts";

/** A Roblox project that already exists in a folder, as far as its files tell. */
export interface ExistingProject {
	language: "luau" | "typescript";
	/** Rojo's project file: default.project.json, else the first *.project.json. */
	projectFile: string | undefined;
	/** The tool manager's file and its pins: Rokit's, Aftman's or Foreman's. */
	manager: ({ file: string } & Pins) | undefined;
	wally: boolean;
	stylua: string | undefined;
	selene: boolean;
	/** The folders and files of the project's own Luau code that the project file maps, at the top. */
	sources: string[];
	/** package.json's name, when it has one. */
	name: string | undefined;
	/** How much of Baseplate a create-baseplate added to it before, if one did. */
	adopted: "agents" | "tools" | undefined;
	/** Why package.json can't be read, when it can't. */
	packageProblem: string | undefined;
	/** The folder already has a mise.toml. */
	mise: boolean;
	/** Places saved from Studio: *.rbxl and *.rbxlx. */
	places: string[];
}

const PACKAGES = new Set(["Packages", "ServerPackages", "DevPackages", "node_modules", "include", "out", "build"]);

const readJson = (file: string): unknown => {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8"));
	} catch {
		return undefined;
	}
};

/**
 * The top folders a Rojo project file's `$path`s point into, and the Luau files it maps at the top,
 * that hold the project's own code.
 */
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

/** What Roblox project `dir` holds, or undefined when nothing in it says it is one. */
export function detectProject(dir: string): ExistingProject | undefined {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return undefined;
	const files = fs.readdirSync(dir);
	const projects = files.filter((file) => file.endsWith(".project.json")).sort();
	const projectFile = projects.includes("default.project.json") ? "default.project.json" : projects[0];
	const manager = managerPins(dir);
	let pkg:
		| {
				name?: unknown;
				dependencies?: Record<string, string>;
				devDependencies?: Record<string, string>;
				baseplate?: { adopted?: unknown };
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
	const adopted = pkg?.baseplate?.adopted;
	const deps = Object.keys({ ...pkg?.dependencies, ...pkg?.devDependencies });
	const typescript = deps.some((name) => name === "roblox-ts" || name.startsWith("@rbxts/"));
	const places = files.filter((file) => /\.rbxlx?$/.test(file));
	const wally = files.includes("wally.toml");
	if (projectFile === undefined && manager === undefined && !wally && !typescript && places.length === 0) {
		return undefined;
	}
	const project = projectFile === undefined ? undefined : readJson(path.join(dir, projectFile));
	return {
		language: typescript ? "typescript" : "luau",
		projectFile,
		manager,
		wally,
		stylua: ["stylua.toml", ".stylua.toml"].find((file) => files.includes(file)),
		selene: files.includes("selene.toml"),
		sources: mappedSources(project, dir),
		name: typeof pkg?.name === "string" && pkg.name !== "" ? pkg.name : undefined,
		adopted: adopted === "agents" || adopted === "tools" ? adopted : undefined,
		packageProblem,
		mise: files.includes("mise.toml") || files.includes(".mise.toml"),
		places,
	};
}
