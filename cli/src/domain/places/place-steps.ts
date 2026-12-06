import fs from "node:fs";
import path from "node:path";
import { templateExtras } from "../../base/template.ts";
import { replaceExact, replaceSection } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import type { Managed } from "../add-ons/questions.ts";

/** The places a multi-place game starts with. */
export const PLACES = ["lobby", "game"];
/**
 * The place that runs the shared code's tests. Each place compiles the shared code, so its specs
 * and end-to-end tests would otherwise run once per place, for the same result.
 */
export const SHARED_TESTS_PLACE = "game";

/** A file of the language's places add-on; the sections that name the world have a partial variant. */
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

/** A starter's files that are each place's own, its entry scripts, UI root and the root's providers; the rest of `src/` is shared. */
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

/** Moves every file of `src/` but the places' own (and `keep`) into the shared code, `projects/common/src`, at the same path. */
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

/** The add-on's files, copied over the game once its code is in place: the shared `places` module. */
export function copyPlacesFiles(dir: string, language: Language) {
	fs.cpSync(path.join(templateExtras(language), "places", "multi", "files"), dir, { recursive: true });
}

/** The template's end-to-end tests are the shared features'; the other places start with none. */
export function copyPlaceTests(dir: string, placeDir: string, place: string) {
	if (place === SHARED_TESTS_PLACE) {
		fs.cpSync(path.join(dir, "tests"), path.join(placeDir, "tests"), { recursive: true });
	} else {
		fs.mkdirSync(path.join(placeDir, "tests", "e2e"), { recursive: true });
		fs.writeFileSync(path.join(placeDir, "tests", "e2e", ".gitkeep"), "");
	}
}

/** The README's layout section, and its commands that now name a place. */
export function multiPlaceReadme(readme: string, layout: string, managed: Managed) {
	const replaceIn = (text: string, from: string, to: string) => replaceExact(text, from, to, "places: README.md");
	let text = replaceSection(readme, "Layout", layout, "places: README.md");
	text = replaceIn(text, "mise run dev       #", "mise run dev lobby #");
	if (managed === "full") text = replaceIn(text, "mise run sync      #", "mise run sync lobby #");
	return text;
}

/** The folder a place's own instances go in under a shared one: `Assets.Lobby`, `ServerStorage.Lobby`. */
export const placeFolder = (place: string) => place.charAt(0).toUpperCase() + place.slice(1);

/**
 * The shared world, projects/common/world: what every place has the same, merged into each place's
 * world (.baseplate/tooling/lib/rojo-project.ts). It maps `ReplicatedStorage.Assets` (a library of assets),
 * `ServerStorage` (props) and `MaterialService`; Workspace, Lighting and the rest stay each
 * place's own, since each place has its own map.
 */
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

/**
 * A place's world: the template's, less what the shared world has (MaterialService), and with its
 * own assets and props in a folder named after it inside the shared `Assets` and `ServerStorage`.
 */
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

/**
 * A place's forge config, with the world it opens in Studio and syncs back to being the place's
 * world and the shared one as game-project.ts writes them, world.project.json.
 */
export function worldForgeConfig(config: string) {
	const where = "places: rbx-forge.config.ts";
	const from = 'projectPath: "world/default.project.json"';
	let text = replaceExact(config, from, 'projectPath: "world.project.json"', where);
	text = replaceExact(text, from, 'projectPath: "world.project.json"', where);
	return replaceExact(text, '"biome check --write world"', '"biome check --write world ../common/world"', where);
}

/** Skills describe one place: a note under each one's title says how their paths map. */
export function addSkillNotes(dir: string, note: string) {
	for (const skill of fs.readdirSync(path.join(dir, ".agents", "skills"))) {
		const file = path.join(dir, ".agents", "skills", skill, "SKILL.md");
		const text = fs.readFileSync(file, "utf8");
		fs.writeFileSync(file, text.replace(/^(# .+\n)/m, `$1\n${note}\n`));
	}
}
