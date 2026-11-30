import fs from "node:fs";
import path from "node:path";
import { stringifyLike } from "../../base/json-text.ts";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { holds, type Kit, type KitName, type Model } from "./kit.ts";

const names = (list: KitName[] | undefined, model: Model) =>
	new Set((list ?? []).filter((one) => holds(model, one.when)).map((one) => one.name));

const toolKey = (line: string) => /^\s*(?:"([^"]+)"|([\w:.-]+))\s*=/.exec(line)?.slice(1).find(Boolean);

/**
 * A mise.toml for a project that has none: base's, with only the tools the kit lists in `[tools]`
 * (each with the comment above it), at base's versions, and its other tables as they are.
 */
export function kitMise(language: Language, kit: Kit, model: Model): string {
	const mise = fs.readFileSync(path.join(templateBase(language), "mise.toml"), "utf8");
	const wanted = names(kit.tools, model);
	const out: string[] = [];
	let inTools = false;
	let pending: string[] = [];
	for (const line of mise.split("\n")) {
		if (/^\[.*\]\s*$/.test(line)) {
			if (inTools) out.push("");
			inTools = line.trim() === "[tools]";
			pending = [];
			out.push(line);
			continue;
		}
		if (!inTools) {
			out.push(line);
			continue;
		}
		if (line.trim().startsWith("#")) pending.push(line);
		else if (line.trim() === "") pending = [];
		else {
			const key = toolKey(line);
			if (key !== undefined && wanted.has(key)) out.push(...pending, line);
			pending = [];
		}
	}
	let text = out.join("\n").replace(OTHERS_NOTE, "# The platforms Baseplate supports.").replace(RENOVATE_NOTE, ".");
	// The binaries of a group of the tooling's packages are on the path only where the project has the group.
	for (const entry of kit.entries) {
		const group = /^tooling-(.+)$/.exec(entry.name)?.[1];
		if (group === undefined || holds(model, entry.when)) continue;
		text = text.replace(new RegExp(`^\\t"[^"]*/packages/${group}/node_modules/\\.bin",\\n`, "m"), "");
	}
	return text;
}

/**
 * A mise.lock for a project that has none: base's, with only the tools the project's mise.toml
 * pins, so `mise install` needs no lookup and Renovate's lock workflow, which keeps base's current,
 * keeps these checksums current too. Returns undefined when base has no lock.
 */
export function kitMiseLock(language: Language, mise: string): string | undefined {
	const file = path.join(templateBase(language), "mise.lock");
	if (!fs.existsSync(file)) return undefined;
	const pinned = new Set(miseToolNames(mise));
	const [head, ...blocks] = fs.readFileSync(file, "utf8").split(/\n(?=\[\[tools\.)/);
	const kept = blocks.filter((block) => {
		const header = /^\[\[tools\.(?:"([^"]+)"|([\w:.-]+))\]\]/.exec(block);
		const name = header?.[1] ?? header?.[2];
		return name !== undefined && pinned.has(name);
	});
	return [head, ...kept].join("\n");
}

/** The names of the tools in a mise.toml's `[tools]` table. */
function miseToolNames(mise: string): string[] {
	const names: string[] = [];
	let inTools = false;
	for (const line of mise.split("\n")) {
		if (/^\[.*\]\s*$/.test(line)) inTools = line.trim() === "[tools]";
		else if (inTools) {
			const key = toolKey(line);
			if (key !== undefined) names.push(key);
		}
	}
	return names;
}

// What base's comments say about tools and workflows a project made without them doesn't have.
const OTHERS_NOTE = "# The platforms Baseplate supports: ree, ror and rbx-merge ship builds for these alone.";
const RENOVATE_NOTE = /; on Renovate's updates,\n# \.github\/workflows\/renovate-fixups\.yml does it\./;

/**
 * Gives the project's package.json the game's packages the kit lists for it (devDependencies, at base's
 * versions: a roblox-ts game's compiler types and ESLint, which an empty project has none of), and base's
 * `packageManager`; makes the file when the project has none. A project without a package.json of its own
 * and a language without one in base (Luau) gets none: the kit's Node packages are in `.baseplate/tooling`.
 * A file the project has keeps its keys in their order, its indentation and its line endings; the new packages
 * follow its own devDependencies unless those are sorted. Returns the names of the packages it added.
 */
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
	const original = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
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
