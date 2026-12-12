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
import { type MiseFiles, setToolVersion, splitLock, withLockBlocks } from "./mise-file.ts";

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

export const kitToolsText = (versions: Record<string, string>) => `${JSON.stringify(versions, null, "\t")}\n`;

/** The files with the tools the tooling runs set to the versions it was built for, and locked at them. */
export function withKitTools(
	language: Language,
	kitTools: Record<string, string>,
	files: MiseFiles,
): { files: MiseFiles; moved: string[] } {
	const drift = kitToolDrift(kitTools, files.mise);
	let mise = files.mise;
	for (const { name, built } of drift) mise = setToolVersion(mise, name, built);
	let lock = files.lock;
	const lockFile = path.join(templateBase(language), "mise.lock");
	if (lock !== undefined && fs.existsSync(lockFile)) {
		const have = new Map(splitLock(lock).blocks.map((block) => [block.name, block.text]));
		const theirs = new Map(
			splitLock(fs.readFileSync(lockFile, "utf8")).blocks.map((block) => [block.name, block.text]),
		);
		const pinned = miseVersions(mise);
		const relock = Object.entries(kitTools).flatMap(([name, built]) => {
			const text = theirs.get(name);
			const current = have.get(name)?.startsWith(`[[tools."${name}"]]\nversion = "${built}"\n`);
			return pinned.has(name) && !current && text !== undefined ? [{ name, text }] : [];
		});
		lock = withLockBlocks(lock, relock);
	}
	return {
		files: { mise, lock },
		moved: drift.map(({ name, pinned, built }) => `${name} ${pinned} → ${built}`),
	};
}
