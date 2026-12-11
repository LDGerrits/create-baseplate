import fs from "node:fs";
import path from "node:path";
import { replaceExact, replaceSection } from "../../base/text-edit.ts";
import { type AddOnChoices, type Managed, managedOf } from "../add-ons/questions.ts";
import {
	addSkillNotes,
	copyPlacesFiles,
	copyPlaceTests,
	makePlaceWorld,
	makeSharedWorld,
	moveSharedCode,
	multiPlaceReadme,
	PLACE_FILES,
	PLACES,
	placeProject,
	placesExtra,
	SHARED_TESTS_PLACE,
	worldForgeConfig,
} from "./place-steps.ts";

const gitignore = (managed: Managed) => `
# Each place's builds and session state
/projects/*/build
/projects/*/.forge
/projects/*/.jest-roblox
${managed === "full" ? "!/projects/*/world/**/*.project.json\n" : ""}`;

export function makeMultiPlaceLuau(dir: string, name: string, choices: AddOnChoices) {
	const managed = managedOf(choices);
	const at = (...parts: string[]) => path.join(dir, ...parts);
	const read = (file: string) => fs.readFileSync(at(file), "utf8");
	const replaceIn = (text: string, from: string, to: string) => replaceExact(text, from, to, "places: the template");
	const extra = (file: string) => placesExtra("luau", managed, file);
	const json = (value: unknown) => `${JSON.stringify(value, undefined, "\t")}\n`;

	const common = at("projects", "common", "src");
	fs.mkdirSync(common, { recursive: true });
	moveSharedCode(dir, "luau");
	copyPlacesFiles(dir, "luau");

	const base = JSON.parse(read("default.project.json")) as { tree: Record<string, Record<string, unknown>> };
	if (managed === "full") makeSharedWorld(dir);
	for (const place of PLACES) {
		const placeDir = at("projects", place);
		for (const file of PLACE_FILES.luau) {
			if (!fs.existsSync(at(file))) continue;
			fs.mkdirSync(path.dirname(path.join(placeDir, file)), { recursive: true });
			fs.writeFileSync(path.join(placeDir, file), intoPlace(read(file)));
		}
		if (managed === "full") makePlaceWorld(dir, placeDir, place);
		copyPlaceTests(dir, placeDir, place);
		fs.writeFileSync(path.join(placeDir, "jest.config.ts"), extra("jest.config.ts").replaceAll("PLACE", place));
		const forge = read("rbx-forge.config.ts")
			.replaceAll("node .baseplate/tooling/scripts/", "node ../../.baseplate/tooling/scripts/")
			.replaceAll('from "./.baseplate/tooling/', 'from "../../.baseplate/tooling/');
		fs.writeFileSync(path.join(placeDir, "rbx-forge.config.ts"), managed === "full" ? worldForgeConfig(forge) : forge);
		const { name: projectName, tree } = JSON.parse(placeProject(base, name, place, "luau")) as Record<string, unknown>;
		fs.writeFileSync(
			path.join(placeDir, "default.project.json"),
			json({
				name: projectName,
				...(place === SHARED_TESTS_PLACE ? {} : { globIgnorePaths: ["../common/src/**/*.spec.luau"] }),
				tree,
			}),
		);
	}

	for (const gone of [
		"src",
		"world",
		"tests",
		"default.project.json",
		"game.project.json",
		"test.project.json",
		"sourcemap.json",
		"rbx-forge.config.ts",
		"jest.config.ts",
	]) {
		fs.rmSync(at(gone), { recursive: true, force: true });
	}

	fs.writeFileSync(
		at(".gitignore"),
		replaceIn(read(".gitignore"), "\n!/default.project.json\n", "\n!/projects/*/default.project.json\n"),
	);
	fs.appendFileSync(at(".gitignore"), gitignore(managed));
	fs.appendFileSync(at(".styluaignore"), "/projects/*/build\n");
	if (fs.existsSync(at("asphalt.toml"))) {
		fs.writeFileSync(
			at("asphalt.toml"),
			replaceIn(
				read("asphalt.toml"),
				'output_path = "src/shared/assets"',
				'output_path = "projects/common/src/shared/assets"',
			).replaceAll("src/shared/assets/Assets.luau", "projects/common/src/shared/assets/Assets.luau"),
		);
	}

	const settings: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(JSON.parse(read(".vscode/settings.json")) as Record<string, unknown>)) {
		if (key === "luau-lsp.sourcemap.rojoProjectFile") {
			settings["luau-lsp.sourcemap.generatorCommand"] = "mise exec -- node .baseplate/tooling/scripts/sourcemap.ts";
			settings["luau-lsp.sourcemap.useVSCodeWatcher"] = true;
		} else settings[key] = value;
	}
	if (settings["luau-lsp.sourcemap.generatorCommand"] === undefined) {
		throw new Error("places: the template's .vscode/settings.json no longer has luau-lsp.sourcemap.rojoProjectFile");
	}
	fs.writeFileSync(at(".vscode", "settings.json"), json(settings));

	let agents = read("AGENTS.md");
	if (managed === "full") {
		agents = replaceIn(
			agents,
			"The map and lighting live in `world/` as files; luau-lsp types them from `sourcemap.json`",
			"Each place's map and lighting live in `world/` as files; luau-lsp types them from the place's `sourcemap.json`",
		);
	}
	agents = replaceIn(agents, "builds the place", "builds every place");
	for (const file of PLACE_FILES.luau) agents = agents.replaceAll(`\`${file}\``, `\`projects/<place>/${file}\``);
	agents = agents
		.replaceAll("`src/", "`projects/common/src/")
		.replaceAll("→ src/", "→ projects/common/src/")
		.replaceAll("`tests/e2e/", "`projects/<place>/tests/e2e/")
		.replaceAll("`world/", "`projects/<place>/world/");
	agents = replaceSection(agents, "Where code goes", extra("AGENTS.md"), "places: AGENTS.md");
	fs.writeFileSync(at("AGENTS.md"), agents);

	const readme = multiPlaceReadme(read("README.md"), extra("README-layout.md"), managed);
	fs.writeFileSync(at("README.md"), readme);

	addSkillNotes(dir, skillNote(managed));
}

/** A place's own client code is a folder below the shared client code, which it reaches through the parent. */
const intoPlace = (code: string) =>
	code
		.replaceAll(/script\.Parent\.(?!(?:App|Ui|Game)\b)/g, "script.Parent.Parent.")
		.replace("storyRoots = { script.Parent }", "storyRoots = { script.Parent.Parent }");

const skillNote = (managed: Managed) =>
	managed === "full"
		? "> This game has several places (see `AGENTS.md`). Below, `world/`, the UI root and the script that mounts it (`src/client/App.luau`, `src/client/Ui.client.luau`), `tests/e2e/`, `build/`, `default.project.json`, `game.project.json` and `sourcemap.json` are each place's, under `projects/<place>/`, and the rest of `src/` is shared, in `projects/common/src/`. Run forge, ror and rojo from the place's folder, and name the place: `mise run dev <place>`, `mise run save <place>`. The world is the place's `world/` and the shared `projects/common/world/` (`ReplicatedStorage.Assets`, `ServerStorage`, `MaterialService`), merged: `mise run save <place>` writes an edit to the folder of the node it is in, so a place's own assets and props go in its `Assets.<Place>` and `ServerStorage.<Place>` folders (`projects/<place>/world/ReplicatedStorage/Assets/<Place>/`, `.../ServerStorage/<Place>/`)."
		: "> This game has several places (see `AGENTS.md`). Below, the UI root and the script that mounts it (`src/client/App.luau`, `src/client/Ui.client.luau`), `tests/e2e/`, `build/`, `default.project.json`, `game.project.json` and `sourcemap.json` are each place's, under `projects/<place>/`, and the rest of `src/` is shared, in `projects/common/src/`. Run forge, ror and rojo from the place's folder, and name the place: `mise run dev <place>`.";
