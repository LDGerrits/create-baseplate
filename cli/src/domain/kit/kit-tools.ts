import fs from "node:fs";
import path from "node:path";
import {
	KIT_TOOLS_FILE,
	kitToolDrift,
	miseVersions,
} from "../../../template/shared/.baseplate/tooling/lib/tool-pins.ts";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import type { Kit } from "./kit.ts";
import { type MiseFiles, setToolVersion } from "./mise-file.ts";
import { relock } from "./project-files.ts";

export { KIT_TOOLS_FILE };

export function kitToolVersions(language: Language, kit: Kit): Record<string, string> {
	const pinned = miseVersions(fs.readFileSync(path.join(templateBase(language), "mise.toml"), "utf8"));
	const out: Record<string, string> = {};
	for (const name of kit.ownedTools ?? []) {
		const version = pinned.get(name);
		if (version === undefined) throw new Error(`kit.json owns ${name}, which base's mise.toml doesn't pin`);
		out[name] = version;
	}
	return out;
}

/** The files with the tools the tooling runs set to the versions it was built for, and locked at them. */
export function withKitTools(
	language: Language,
	kitTools: Record<string, string>,
	files: MiseFiles,
): { files: MiseFiles; moved: string[] } {
	const drift = kitToolDrift(kitTools, files.mise);
	let mise = files.mise;
	for (const { name, built } of drift) mise = setToolVersion(mise, name, built);
	const pinned = miseVersions(mise);
	const { lock } = files;
	const stale = Object.entries(kitTools)
		.filter(([name, built]) => pinned.has(name) && !lock?.includes(`[[tools."${name}"]]\nversion = "${built}"\n`))
		.map(([name]) => name);
	return {
		files: { mise, lock: lock === undefined ? undefined : relock(language, lock, stale) },
		moved: drift.map(({ name, pinned, built }) => `${name} ${pinned} → ${built}`),
	};
}
