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
# Each place's generated files
/projects/*/build
${managed === "full" ? "/projects/*/src/world.d.ts\n" : ""}/projects/*/.forge
/projects/*/.jest-roblox
${managed === "full" ? "!/projects/*/world/**/*.project.json\n" : ""}`;

/**
 * TypeScript 6 and later no longer infer rootDir: it must hold every source. The compiler rejects
 * project paths into a folder inside rootDir, and Sloptor writes only inside its tsconfig's folder.
 */
export function makeMultiPlaceTypeScript(dir: string, name: string, choices: AddOnChoices) {
	const managed = managedOf(choices);
	const at = (...parts: string[]) => path.join(dir, ...parts);
	const read = (file: string) => fs.readFileSync(at(file), "utf8");
	const replaceIn = (text: string, from: string, to: string) => replaceExact(text, from, to, "places: the template");
	const extra = (file: string) => placesExtra("typescript", managed, file);
	const common = at("projects", "common", "src");
	fs.mkdirSync(common, { recursive: true });

	moveSharedCode(dir, "typescript", ["src/world.d.ts"]);
	copyPlacesFiles(dir, "typescript");

	const base = JSON.parse(read("default.project.json")) as { tree: Record<string, Record<string, unknown>> };
	if (managed === "full") makeSharedWorld(dir);
	for (const place of PLACES) {
		const placeDir = at("projects", place);
		for (const file of PLACE_FILES.typescript) {
			if (!fs.existsSync(at(file))) continue;
			const inPlace = path.posix.join("projects", place, file);
			const code = read(file)
				.replace(/(\b(?:from|import)\s*\(?\s*")(\.{1,2}\/[^"]*)"/g, (whole, lead: string, specifier: string) => {
					const target = path.posix.join(path.posix.dirname(file), specifier);
					if (PLACE_FILES.typescript.some((own) => own.replace(/\.tsx?$/, "") === target)) return whole;
					const shared = path.posix.relative(path.posix.dirname(inPlace), path.posix.join("projects/common", target));
					return `${lead}${shared}"`;
				})
				.replace("[script.Parent].filterUndefined()", "[script.Parent?.Parent].filterUndefined()")
				.replace(
					/^(\s*)Flamework\.addPathsGlob\("src\/([^"]*)"\);$/gm,
					`$1Flamework.addPathsGlob("projects/common/src/$2");\n$1Flamework.addPathsGlob("projects/${place}/src/$2");`,
				);
			fs.mkdirSync(path.dirname(path.join(placeDir, file)), { recursive: true });
			fs.writeFileSync(path.join(placeDir, file), code);
		}
		if (managed === "full") makePlaceWorld(dir, placeDir, place);
		copyPlaceTests(dir, placeDir, place);
		fs.writeFileSync(path.join(placeDir, "jest.config.ts"), extra("jest.config.ts").replaceAll("PLACE", place));
		let forge = read("rbx-forge.config.ts")
			.replaceAll("node .baseplate/tooling/scripts/", "node ../../.baseplate/tooling/scripts/")
			.replaceAll('from "./.baseplate/tooling/', 'from "../../.baseplate/tooling/');
		forge = replaceIn(
			forge,
			'import type { ForgeConfig } from "rbx-forge";',
			'import { fileURLToPath } from "node:url";\nimport type { ForgeConfig } from "rbx-forge";',
		);
		forge = replaceIn(
			forge,
			'args: ["build", "--json"], project: "tsconfig.json"',
			// Sloptor reads --rojo from the tsconfig's folder, the root, so the path is absolute.
			`args: ["build", "--json", "--rojo", fileURLToPath(new URL("default.project.json", import.meta.url)), "--includePath", "../../include"], project: "../../tsconfig.${place}.json"`,
		);
		fs.writeFileSync(path.join(placeDir, "rbx-forge.config.ts"), managed === "full" ? worldForgeConfig(forge) : forge);
		fs.writeFileSync(path.join(placeDir, "default.project.json"), placeProject(base, name, place, "typescript"));
		const json = (value: unknown) => `${JSON.stringify(value, undefined, "\t")}\n`;
		fs.writeFileSync(
			at(`tsconfig.${place}.json`),
			json({
				extends: "./tsconfig.json",
				compilerOptions: {
					rootDir: "projects",
					outDir: `out/${place}`,
					tsBuildInfoFile: `out/${place}/tsconfig.tsbuildinfo`,
					noEmit: false,
				},
				include: ["projects/common/src", `projects/${place}/src`],
				...(place === SHARED_TESTS_PLACE
					? {}
					: { exclude: ["projects/common/src/**/*.spec.ts", "projects/common/src/**/*.spec.tsx"] }),
			}),
		);
		fs.writeFileSync(
			path.join(placeDir, "tsconfig.json"),
			json({ extends: `../../tsconfig.${place}.json`, references: [{ path: "../../.baseplate/tooling" }] }),
		);
	}

	for (const gone of ["src", "world", "tests", "default.project.json", "rbx-forge.config.ts", "jest.config.ts"]) {
		fs.rmSync(at(gone), { recursive: true, force: true });
	}

	fs.writeFileSync(
		at("tsconfig.json"),
		replaceIn(
			replaceIn(read("tsconfig.json"), '"rootDir": "src",', '"rootDir": "projects/common/src",\n\t\t"noEmit": true,'),
			'"include": ["src"]',
			'"include": ["projects/common/src"]',
		),
	);
	fs.writeFileSync(
		at(".gitignore"),
		replaceIn(read(".gitignore"), "\n!/default.project.json\n", "\n!/projects/*/default.project.json\n"),
	);
	fs.appendFileSync(at(".gitignore"), gitignore(managed));
	if (fs.existsSync(at("asphalt.toml"))) {
		fs.writeFileSync(
			at("asphalt.toml"),
			replaceIn(
				read("asphalt.toml"),
				'output_path = "src/shared/assets"',
				'output_path = "projects/common/src/shared/assets"',
			),
		);
	}

	let agents = replaceSection(read("AGENTS.md"), "Where code goes", extra("AGENTS.md"), "places: AGENTS.md");
	agents = replaceIn(agents, "`tests/e2e/<feature>.luau`", "`projects/<place>/tests/e2e/<feature>.luau`");
	if (managed === "full") {
		agents = replaceIn(
			agents,
			"live in `world/` as files; code reaches them through the types in `src/world.d.ts`",
			"live in each place's `world/` as files; that place's code reaches them through the types in its `src/world.d.ts`",
		);
	}
	agents = replaceIn(
		agents,
		"in `default.project.json` and add it to",
		"in each place's `default.project.json` and add it to",
	);
	agents = placePaths(agents);
	if (managed === "full") agents = agents.replaceAll("under `world/`", "under a place's `world/`");
	fs.writeFileSync(at("AGENTS.md"), agents);

	fs.writeFileSync(at("README.md"), multiPlaceReadme(read("README.md"), extra("README-layout.md"), managed));

	const buildUi = at(".agents", "skills", "build-ui", "SKILL.md");
	if (fs.existsSync(buildUi)) {
		let skill = fs.readFileSync(buildUi, "utf8");
		skill = examplesIntoPlace(placePaths(skill));
		fs.writeFileSync(buildUi, skill);
	}
	addSkillNotes(dir, skillNote(managed));
}

/** A place file's import of shared client code, from the place's own client folder. */
export const intoPlace = (code: string) =>
	code.replace(/(\bfrom ")\.\/([^"]*)"/g, (whole, lead: string, target: string) =>
		PLACE_FILES.typescript.some((own) => own.replace(/\.tsx?$/, "") === `src/client/${target}`)
			? whole
			: `${lead}../../../common/src/client/${target}"`,
	);

const examplesIntoPlace = (skill: string) =>
	skill.replace(/```tsx?\n\/\/ projects\/<place>\/src\/[^\n]*\n[\s\S]*?```/g, intoPlace);

const PLACE_PATHS = PLACE_FILES.typescript.filter((file) => !file.endsWith("ui.storybook.ts"));

function placePaths(text: string) {
	let result = text;
	for (const file of PLACE_PATHS) {
		result = result
			.replaceAll(`// ${file}`, `// projects/<place>/${file}`)
			.replaceAll(`\`${file}\``, `each place's \`${file}\``);
	}
	return result
		.replace(/`src\/(?!world\.d\.ts`)/g, (whole, offset: number) =>
			result.slice(Math.max(0, offset - 13), offset) === "each place's " ? whole : "`projects/common/src/",
		)
		.replace(/(\/\/ )src\//g, "$1projects/common/src/")
		.replaceAll("`world/Workspace/", "`projects/<place>/world/Workspace/");
}

const skillNote = (managed: Managed) =>
	managed === "full"
		? "> This game has several places (see `AGENTS.md`). Below, `world/`, `src/world.d.ts`, `tests/e2e/`, `build/`, `game.project.json`, the entry scripts and the UI root (`src/server/runtime.server.ts`, `src/client/runtime.client.tsx`, `src/client/app.tsx`, `src/client/providers.tsx`) are each place's, under `projects/<place>/`, and the rest of `src/` is shared, in `projects/common/src/`. Run forge, ror and rojo from the place's folder, and name the place: `mise run dev <place>`, `mise run save <place>`. The world is the place's `world/` and the shared `projects/common/world/` (`ReplicatedStorage.Assets`, `ServerStorage`, `MaterialService`), merged: `mise run save <place>` writes an edit to the folder of the node it is in, so a place's own assets and props go in its `Assets.<Place>` and `ServerStorage.<Place>` folders (`projects/<place>/world/ReplicatedStorage/Assets/<Place>/`, `.../ServerStorage/<Place>/`)."
		: "> This game has several places (see `AGENTS.md`). Below, `tests/e2e/`, `build/`, `game.project.json`, the entry scripts and the UI root (`src/server/runtime.server.ts`, `src/client/runtime.client.tsx`, `src/client/app.tsx`, `src/client/providers.tsx`) are each place's, under `projects/<place>/`, and the rest of `src/` is shared, in `projects/common/src/`. Run forge, ror and rojo from the place's folder, and name the place: `mise run dev <place>`.";
