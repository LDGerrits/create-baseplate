import fs from "node:fs";
import path from "node:path";
import {
	KIT_TOOLS_FILE,
	kitToolDrift,
	miseVersions,
} from "../../../template/luau/base/.baseplate/tooling/scripts/tool-pins.ts";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { lockBlocks } from "./biome-pin.ts";
import type { Kit } from "./kit.ts";

export { KIT_TOOLS_FILE };

const readText = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);

/** The tools the kit owns, at the versions base's mise.toml pins: what kit-tools.json holds. */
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

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * mise.toml and mise.lock with each tool the kit owns that the game pins at the version `kitTools` gives,
 * and its lock entry taken from the template's lock, which needs no network; `edited` holds mise.toml's and
 * mise.lock's text where sync has changed them already. Each file is undefined where it needs no change; `moved` says what moved.
 */
export function withKitTools(
	dir: string,
	language: Language,
	kitTools: Record<string, string>,
	edited: { mise?: string; lock?: string } = {},
): { mise?: string; lock?: string; moved: string[] } {
	const miseText = edited.mise ?? readText(path.join(dir, "mise.toml"));
	if (miseText === undefined) return { moved: [] };
	const drift = kitToolDrift(kitTools, miseText);
	const lockText = edited.lock ?? readText(path.join(dir, "mise.lock"));
	const baseLock = readText(path.join(templateBase(language), "mise.lock"));
	const lockStale = (name: string, built: string) =>
		lockText !== undefined &&
		!new RegExp(`^\\[\\[tools\\."${escapeRegex(name)}"\\]\\]\\nversion = "${escapeRegex(built)}"$`, "m").test(lockText);
	const pinned = miseVersions(miseText);
	const relock = Object.entries(kitTools).filter(
		([name, built]) => pinned.get(name) !== undefined && lockStale(name, built),
	);
	if (drift.length === 0 && relock.length === 0) return { moved: [] };
	let mise = miseText;
	for (const { name, pinned: from, built } of drift) {
		mise = mise.replace(
			new RegExp(`^("${escapeRegex(name)}"\\s*=\\s*(?:\\{[^\\n]*?\\bversion\\s*=\\s*)?")${escapeRegex(from)}"`, "m"),
			`$1${built}"`,
		);
	}
	let lock: string | undefined;
	if (lockText !== undefined && baseLock !== undefined) {
		const mine = lockBlocks(lockText);
		const theirs = new Map(lockBlocks(baseLock).blocks.map((block) => [block.name, block.text]));
		const blocks = mine.blocks.map((block) => {
			const wanted = relock.some(([name]) => name === block.name) ? theirs.get(block.name) : undefined;
			return { name: block.name, text: (wanted ?? block.text).replace(/\n*$/, "\n") };
		});
		// A tool the lock doesn't list yet goes where `mise lock` would put it, in order of name.
		for (const [name] of relock) {
			const text = theirs.get(name);
			if (text === undefined || blocks.some((block) => block.name === name)) continue;
			const at = blocks.findIndex((block) => block.name > name);
			blocks.splice(at < 0 ? blocks.length : at, 0, { name, text: text.replace(/\n*$/, "\n") });
		}
		const next = [mine.head.replace(/\n*$/, "\n"), ...blocks.map((block) => block.text)]
			.join("\n")
			.replace(/\n+$/, "\n");
		if (next !== lockText) lock = next;
	}
	return {
		...(mise === miseText ? {} : { mise }),
		...(lock === undefined ? {} : { lock }),
		moved: drift.map(({ name, pinned: from, built }) => `${name} ${from} → ${built}`),
	};
}

/** The rule of the template's renovate.json that leaves the tools the tooling runs to create-baseplate. */
const KIT_TOOLS_RULE = /\t\t\{\n\t\t\t"description": "The tools Baseplate's tooling runs[\s\S]*?\n\t\t\}/;
/** The rules a game had for those tools before they moved with create-baseplate: Rojo's and the one for ree, rur and ror. */
const OLD_RULES = [
	/,\n\t\t\{\n\t\t\t"description": "Never merged without a person: a Rojo update[\s\S]*?\n\t\t\}(?=,?\n)/,
	/,\n\t\t\{\n\t\t\t"description": "ree, rur and ror[\s\S]*?\n\t\t\}(?=,?\n)/,
];

/**
 * The game's `.github/renovate.json` with the template's rule that turns off updates of the tools the
 * tooling runs, in place of the rules it had for them; undefined where it has the rule already, or where
 * its text isn't as the template wrote it.
 */
export function withKitToolsRenovate(dir: string, language: Language): string | undefined {
	const text = readText(path.join(dir, ".github", "renovate.json"));
	const rule = KIT_TOOLS_RULE.exec(readText(path.join(templateBase(language), ".github", "renovate.json")) ?? "")?.[0];
	if (text === undefined || rule === undefined || KIT_TOOLS_RULE.test(text)) return undefined;
	const kept = OLD_RULES.reduce((now, old) => now.replace(old, ""), text);
	const end = kept.indexOf("\n\t\t}\n\t]");
	if (!kept.includes('\t"packageRules": [\n') || end < 0) return undefined;
	return `${kept.slice(0, end)}\n\t\t},\n${rule}${kept.slice(end + "\n\t\t}".length)}`;
}
