import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { addTools, lockedNames, type MiseFiles, readTools, removeTool, toolBlock } from "./mise-file.ts";
import { relock } from "./project-files.ts";

const BIOME_TOOL = "aqua:biomejs/biome";

const hasBiomeConfig = (dir: string) =>
	["biome.json", "biome.jsonc"].some((file) => fs.existsSync(path.join(dir, file)));

export function ownsBiome(dir: string): boolean {
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as Record<
			string,
			Record<string, string>
		>;
		return "@biomejs/biome" in { ...pkg.dependencies, ...pkg.devDependencies };
	} catch {
		return false;
	}
}

export const withoutBiomePin = (mise: string) => removeTool(mise, BIOME_TOOL);

/** The project's files with Biome pinned and locked, when it has a biome.json and no Biome of its own. */
export function withBiomePin(dir: string, language: Language, files: MiseFiles): MiseFiles {
	if (!hasBiomeConfig(dir) || ownsBiome(dir)) return files;
	const pin = toolBlock(fs.readFileSync(path.join(templateBase(language), "mise.toml"), "utf8"), BIOME_TOOL);
	if (pin === undefined) return files;
	const { mise, lock } = files;
	return {
		mise: readTools(mise).some((tool) => tool.name.endsWith("biome")) ? mise : addTools(mise, pin),
		lock: lock === undefined || lockedNames(lock).has(BIOME_TOOL) ? lock : relock(language, lock, [BIOME_TOOL]),
	};
}
