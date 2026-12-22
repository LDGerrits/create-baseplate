import fs from "node:fs";
import path from "node:path";
import { readIfThere } from "../../base/files.ts";
import { stringifyLike } from "../../base/json-text.ts";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { holds, type Kit, type KitName, type Model } from "./kit.ts";
import {
	lockedNames,
	lockOnly,
	onlyTools,
	readTools,
	splitLock,
	withLockBlocks,
	withoutPathEntries,
} from "./mise-file.ts";

const names = (list: KitName[] | undefined, model: Model) =>
	new Set((list ?? []).filter((one) => holds(model, one.when)).map((one) => one.name));

export function kitMise(language: Language, kit: Kit, model: Model): string {
	const mise = fs.readFileSync(path.join(templateBase(language), "mise.toml"), "utf8");
	const gone = new Set(
		kit.entries
			.filter((entry) => !holds(model, entry.when))
			.flatMap((entry) => /^tooling-(.+)$/.exec(entry.name)?.[1] ?? []),
	);
	return withoutPathEntries(onlyTools(mise, names(kit.tools, model)), (entry) =>
		[...gone].some((group) => entry.endsWith(`/packages/${group}/node_modules/.bin`)),
	);
}

const baseLock = (language: Language) => fs.readFileSync(path.join(templateBase(language), "mise.lock"), "utf8");

export const kitMiseLock = (language: Language, mise: string) =>
	lockOnly(baseLock(language), new Set(readTools(mise).map((tool) => tool.name)));

/** The lock with base's entries for the named tools, so `mise install` needs no `mise lock`. */
export const relock = (language: Language, lock: string, names: string[]) =>
	withLockBlocks(
		lock,
		splitLock(baseLock(language)).blocks.filter((block) => names.includes(block.name)),
	);

export function hasUnlockedTools(mise: string, lock: string): boolean {
	const locked = lockedNames(lock);
	return readTools(mise).some((tool) => !locked.has(tool.name));
}

export function addKitPackages(
	dir: string,
	language: Language,
	kit: Kit,
	model: Model,
	options: { setManager?: boolean; name?: string } = {},
): string[] {
	const setManager = options.setManager ?? true;
	const baseFile = path.join(templateBase(language), "package.json");
	if (!fs.existsSync(baseFile)) return [];
	const base = JSON.parse(fs.readFileSync(baseFile, "utf8")) as {
		packageManager?: string;
		devDependencies?: Record<string, string>;
	};
	const file = path.join(dir, "package.json");
	const original = readIfThere(file);
	const pkg = (
		original === undefined
			? { name: options.name ?? path.basename(dir), private: true, type: "module" }
			: JSON.parse(original)
	) as Record<string, unknown>;
	const wanted = names(kit.packages, model);
	const have = (pkg.devDependencies ?? {}) as Record<string, string>;
	const added = Object.entries(base.devDependencies ?? {}).filter(([name]) => wanted.has(name) && !(name in have));
	const manager = setManager && pkg.packageManager === undefined ? base.packageManager : undefined;
	if (added.length === 0 && manager === undefined) return [];
	const own = Object.entries(have);
	const sorted = own.every(([name], i) => i === 0 || (own[i - 1]?.[0] ?? "").localeCompare(name) <= 0);
	const all = [...own, ...added];
	const devDependencies = Object.fromEntries(sorted ? all.sort(([a], [b]) => a.localeCompare(b)) : all);
	const next: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(pkg)) next[key] = key === "devDependencies" ? devDependencies : value;
	next.devDependencies ??= devDependencies;
	if (manager !== undefined) next.packageManager = manager;
	fs.writeFileSync(file, stringifyLike(next, original));
	return added.map(([name]) => name);
}
