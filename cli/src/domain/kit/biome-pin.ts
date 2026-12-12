import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import {
	addTools,
	lockedNames,
	type MiseFiles,
	readTools,
	removeTool,
	splitLock,
	toolBlock,
	withLockBlocks,
} from "./mise-file.ts";

export const BIOME_TOOL = "aqua:biomejs/biome";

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
	const base = templateBase(language);
	const pin = toolBlock(fs.readFileSync(path.join(base, "mise.toml"), "utf8"), BIOME_TOOL);
	if (pin === undefined) return files;
	const pinned = readTools(files.mise).some((tool) => tool.name.endsWith("biome"));
	let lock = files.lock;
	const lockFile = path.join(base, "mise.lock");
	if (lock !== undefined && fs.existsSync(lockFile) && !lockedNames(lock).has(BIOME_TOOL)) {
		const block = splitLock(fs.readFileSync(lockFile, "utf8")).blocks.find((one) => one.name === BIOME_TOOL);
		if (block !== undefined) lock = withLockBlocks(lock, [block]);
	}
	return { mise: pinned ? files.mise : addTools(files.mise, pin), lock };
}
