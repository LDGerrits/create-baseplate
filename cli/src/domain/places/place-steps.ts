import fs from "node:fs";
import path from "node:path";
import { templateExtras } from "../../base/template.ts";
import { replaceExact, replaceSection } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import type { Managed } from "../add-ons/questions.ts";

export const PLACES = ["lobby", "game"];
export const SHARED_TESTS_PLACE = "game";

export const placesExtra = (language: Language, managed: Managed, file: string) =>
	fs.readFileSync(
		path.join(
			templateExtras(language),
			"places",
			"multi",
			managed === "full" ? file : file.replace(/\.md$/, ".partial.md"),
		),
		"utf8",
	);

export const PLACE_FILES: Record<Language, string[]> = {
	typescript: [
		"src/server/runtime.server.ts",
		"src/client/runtime.client.tsx",
		"src/client/react-config.ts",
		"src/client/app.tsx",
		"src/client/providers.tsx",
		"src/client/ui.storybook.ts",
	],
	luau: ["src/client/App.luau", "src/client/Ui.client.luau", "src/client/Game.storybook.luau"],
};

type Node = Record<string, unknown>;

const SIDES = ["server", "client", "shared"] as const;

function sideNode(tree: Node, side: (typeof SIDES)[number]): Node | undefined {
	const child = (parent: unknown, ...names: string[]) =>
		names.map((name) => (parent as Node | undefined)?.[name]).find((node) => node !== undefined) as Node | undefined;
	if (side === "server") return child(tree, "ServerScriptService");
	if (side === "client") return child(child(tree, "StarterPlayer"), "StarterPlayerScripts");
	return child(child(tree, "ReplicatedStorage"), "shared", "Shared");
}

function underFolder(node: unknown, move: (path: string) => string): unknown {
	if (Array.isArray(node) || node === null || typeof node !== "object") return node;
	return Object.fromEntries(
		Object.entries(node).map(([key, value]) => [
			key,
			key === "$path" && typeof value === "string" ? move(value) : underFolder(value, move),
		]),
	);
}

/**
 * A place's project file, to be written by hand from then on: the base game's, with the packages'
 * paths from the place's folder and each side's folder replaced by the shared code's, and the place's
 * own as a child named `Place`. A roblox-ts place mounts what it compiles to, `out/<place>/`.
 */
export function placeProject(base: { tree: Node }, name: string, place: string, language: Language): string {
	const typescript = language === "typescript";
	const tree = underFolder(base.tree, (mount) => path.posix.join("../..", mount)) as Node;
	for (const side of SIDES) {
		const node = sideNode(tree, side);
		if (node === undefined) throw new Error(`places: the template's project file has no ${side} mount`);
		const own = typescript ? `../../out/${place}/${place}/src/${side}` : `src/${side}`;
		const has = PLACE_FILES[language].some((file) => file.startsWith(`src/${side}/`));
		const common = typescript ? `../../out/${place}/common/src/${side}` : `../common/src/${side}`;
		node.$path = { optional: common };
		node.Place = { $path: has ? own : { optional: own } };
	}
	return `${JSON.stringify({ name: `${name}-${place}`, tree }, undefined, "\t")}\n`;
}

export function moveSharedCode(dir: string, language: Language, keep: string[] = []) {
	const own = new Set([...PLACE_FILES[language], ...keep]);
	for (const entry of fs.readdirSync(path.join(dir, "src"), { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const file = path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
		if (own.has(file)) continue;
		const to = path.join(dir, "projects", "common", file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.renameSync(path.join(dir, file), to);
	}
}

export function copyPlacesFiles(dir: string, language: Language) {
	fs.cpSync(path.join(templateExtras(language), "places", "multi", "files"), dir, { recursive: true });
}

export function copyPlaceTests(dir: string, placeDir: string, place: string) {
	if (place === SHARED_TESTS_PLACE) {
		fs.cpSync(path.join(dir, "tests"), path.join(placeDir, "tests"), { recursive: true });
	} else {
		fs.mkdirSync(path.join(placeDir, "tests", "e2e"), { recursive: true });
		fs.writeFileSync(path.join(placeDir, "tests", "e2e", ".gitkeep"), "");
	}
}

export function multiPlaceReadme(readme: string, layout: string, managed: Managed) {
	const replaceIn = (text: string, from: string, to: string) => replaceExact(text, from, to, "places: README.md");
	let text = replaceSection(readme, "Layout", layout, "places: README.md");
	text = replaceIn(text, "mise run play      #", "mise run play lobby #");
	text = replaceIn(text, "mise run dev       #", "mise run dev lobby #");
	if (managed === "full") text = replaceIn(text, "mise run save      #", "mise run save lobby #");
	return text;
}

const placeFolder = (place: string) => place.charAt(0).toUpperCase() + place.slice(1);

export function makeSharedWorld(dir: string) {
	const world = path.join(dir, "projects", "common", "world");
	const from = path.join(dir, "world");
	const project = JSON.parse(fs.readFileSync(path.join(from, "default.project.json"), "utf8")) as {
		tree: Record<string, unknown>;
	};
	const tree = Object.fromEntries(
		["MaterialService", "ReplicatedStorage", "ServerStorage"].map((service) => [service, project.tree[service]]),
	);
	fs.mkdirSync(world, { recursive: true });
	fs.writeFileSync(
		path.join(world, "default.project.json"),
		`${JSON.stringify({ name: "shared-world", tree: { $className: "DataModel", ...tree } }, undefined, "\t")}\n`,
	);
	fs.cpSync(path.join(from, "material-service.project.json"), path.join(world, "material-service.project.json"));
	for (const folder of ["MaterialService", "ReplicatedStorage/Assets", "ServerStorage"]) {
		fs.cpSync(path.join(from, folder), path.join(world, folder), { recursive: true });
	}
}

export function makePlaceWorld(dir: string, placeDir: string, place: string) {
	const world = path.join(placeDir, "world");
	fs.cpSync(path.join(dir, "world"), world, { recursive: true });
	fs.rmSync(path.join(world, "MaterialService"), { recursive: true });
	fs.rmSync(path.join(world, "material-service.project.json"));
	const folder = placeFolder(place);
	for (const parent of ["ReplicatedStorage/Assets", "ServerStorage"]) {
		const inside = path.join(world, parent, folder);
		fs.rmSync(path.join(world, parent, ".gitkeep"));
		fs.mkdirSync(inside, { recursive: true });
		fs.writeFileSync(path.join(inside, ".gitkeep"), "");
	}
	const file = path.join(world, "default.project.json");
	const project = JSON.parse(fs.readFileSync(file, "utf8")) as { tree: Record<string, Record<string, unknown>> };
	delete project.tree.MaterialService;
	project.tree.ReplicatedStorage = {
		$className: "ReplicatedStorage",
		Assets: { $className: "Folder", [folder]: { $path: `ReplicatedStorage/Assets/${folder}` } },
	};
	project.tree.ServerStorage = { [folder]: { $path: `ServerStorage/${folder}` } };
	fs.writeFileSync(file, `${JSON.stringify(project, undefined, "\t")}\n`);
}

export function worldForgeConfig(config: string) {
	const where = "places: rbx-forge.config.ts";
	const from = 'projectPath: "world/default.project.json"';
	let text = replaceExact(config, from, 'projectPath: "world.project.json"', where);
	text = replaceExact(text, from, 'projectPath: "world.project.json"', where);
	return replaceExact(text, '"biome check --write world"', '"biome check --write world ../common/world"', where);
}

/** The skills that name a single place's paths. */
const SKILLS_WITH_PATHS = ["build-ui", "write-tests", "edit-world", "improve-performance"];

const SHARED_WORLD_NOTE =
	"> The world is the place's `world/` and the shared `projects/common/world/` (`ReplicatedStorage.Assets`, a library of assets; `ServerStorage`, props; `MaterialService`), merged into each place's; Workspace, Lighting and the other services are each place's own, since each has its own map. The two never claim one key: a service or folder is mapped in one of them, or each gives it its own children; `mise run generate` fails otherwise, and names the node. Studio opens a place built from both (`projects/<place>/world.project.json`, generated), and `mise run save <place>` writes an edit to the folder of the node it is in: what Studio puts directly under `Assets`, `ServerStorage` or `MaterialService` goes to the shared world, so put a place's own assets and props in its `Assets.<Place>` and `ServerStorage.<Place>` folders (`projects/<place>/world/ReplicatedStorage/Assets/<Place>/`, `.../ServerStorage/<Place>/`).";

/** Puts the note on where a place's files are at the top of each skill that names their paths. */
export function addSkillNotes(dir: string, note: string, managed: Managed) {
	for (const skill of SKILLS_WITH_PATHS) {
		const file = path.join(dir, ".agents", "skills", skill, "SKILL.md");
		if (!fs.existsSync(file)) continue;
		const notes = skill === "edit-world" && managed === "full" ? `${note}\n>\n${SHARED_WORLD_NOTE}` : note;
		const text = fs.readFileSync(file, "utf8");
		fs.writeFileSync(file, text.replace(/^(# .+\n)/m, `$1\n${notes}\n`));
	}
}
