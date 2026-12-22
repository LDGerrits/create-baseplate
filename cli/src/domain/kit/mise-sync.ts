import path from "node:path";
import { readIfThere } from "../../base/files.ts";
import type { Language } from "../add-ons/language.ts";
import type { Files } from "../agent-files/agent-files.ts";
import { withBiomePin } from "./biome-pin.ts";
import { KIT_TOOLS_FILE, withKitTools } from "./kit-tools.ts";
import { type MiseFiles, withPathEntries } from "./mise-file.ts";

export interface MiseTarget {
	/** The text mise.toml and mise.lock should have, where it differs from the game's. */
	mise?: string;
	lock?: string;
	/** What is out of date, for `--check`. */
	problems: string[];
	/** What changed, for a sync. */
	changes: string[];
}

const GROUP_FILE = /^(\.baseplate\/tooling\/packages\/[^/]+)\/package\.json$/;
const groupBins = (tooling: Files) =>
	Object.keys(tooling)
		.flatMap((file) => file.match(GROUP_FILE)?.[1] ?? [])
		.map((group) => `{{config_root}}/${group}/node_modules/.bin`);

/**
 * What the game's mise.toml and mise.lock become with this version's tooling: the binaries of the tooling's
 * packages on `_.path`, Biome where the game has a biome.json, and the tools the tooling runs at the versions it was
 * built for (not in a project that existed before Baseplate, which keeps its own pins).
 */
export function targetMise(dir: string, language: Language, tooling: Files, keepsOwnPins: boolean): MiseTarget {
	const target: MiseTarget = { problems: [], changes: [] };
	const mise = readIfThere(path.join(dir, "mise.toml"));
	if (mise === undefined) return target;
	const original: MiseFiles = { mise, lock: readIfThere(path.join(dir, "mise.lock")) };
	let files = original;

	const pathed = withPathEntries(files.mise, groupBins(tooling));
	if (pathed !== undefined) {
		files = { ...files, mise: pathed };
		target.problems.push(
			"mise.toml's _.path lacks the binaries of the tooling's packages the project has: run `mise run upgrade`, which adds them.",
		);
		target.changes.push("updated mise.toml: the binaries of the tooling's packages are on its _.path");
	}

	const biome = withBiomePin(dir, language, files);
	if (biome.mise !== files.mise || biome.lock !== files.lock) {
		target.problems.push(
			"The project has a biome.json but mise.toml or mise.lock lacks Biome: run `mise run upgrade`, which adds it.",
		);
	}
	if (biome.mise !== files.mise) target.changes.push("updated mise.toml: pinned Biome, which mise installs now");
	if (biome.lock !== files.lock) target.changes.push("updated mise.lock: locked Biome");
	files = biome;

	const kitTools = tooling[KIT_TOOLS_FILE];
	if (kitTools !== undefined && !keepsOwnPins) {
		const tools = withKitTools(language, JSON.parse(kitTools) as Record<string, string>, files);
		for (const moved of tools.moved) {
			target.problems.push(
				`mise.toml pins ${moved.replace(" → ", ", but this version's tooling runs ")}: run \`mise run upgrade\`.`,
			);
			target.changes.push(`updated mise.toml: ${moved}, the version the tooling runs`);
		}
		if (tools.moved.length === 0 && tools.files.lock !== files.lock) {
			target.problems.push("mise.lock doesn't lock the tools the tooling runs at their pins: run `mise run upgrade`.");
		}
		files = tools.files;
	}

	if (files.mise !== original.mise) target.mise = files.mise;
	if (files.lock !== original.lock) target.lock = files.lock;
	return target;
}
