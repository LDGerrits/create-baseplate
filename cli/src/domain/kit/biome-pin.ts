import fs from "node:fs";
import path from "node:path";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";

/** Biome's name in mise.toml and mise.lock. */
export const BIOME_TOOL = "aqua:biomejs/biome";

const readText = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);

/** Whether the project configures Biome, which is when the kit gives it Biome. */
const hasBiomeConfig = (dir: string) =>
	["biome.json", "biome.jsonc"].some((file) => fs.existsSync(path.join(dir, file)));

/** Whether the project's package.json lists Biome: its own copy comes first on the path, so the kit pins none. */
export function ownsBiome(dir: string): boolean {
	try {
		const pkg = JSON.parse(readText(path.join(dir, "package.json")) ?? "{}") as Record<string, Record<string, string>>;
		return "@biomejs/biome" in { ...pkg.dependencies, ...pkg.devDependencies };
	} catch {
		return false;
	}
}

/** `text` without the Biome pin and the comment above it. */
export const withoutBiomePin = (text: string) =>
	text.replace(new RegExp(`(?:^#[^\\n]*\\n)*^"${BIOME_TOOL}" = "[^"]+"\\n`, "m"), "");

/** Whether mise.toml pins a Biome, by any backend. */
const pinsBiome = (mise: string) => /^\s*"?[\w:@/.-]*biome"?\s*=/m.test(mise);

/** The name of each tool's table in a mise.lock, with its text, and the text before the first. */
export function lockBlocks(lock: string): { head: string; blocks: { name: string; text: string }[] } {
	const [head = "", ...blocks] = lock.split(/\n(?=\[\[tools\.)/);
	return {
		head,
		blocks: blocks.map((text) => {
			const header = /^\[\[tools\.(?:"([^"]+)"|([\w:.-]+))\]\]/.exec(text);
			return { name: header?.[1] ?? header?.[2] ?? "", text };
		}),
	};
}

/**
 * mise.toml and mise.lock with Biome pinned and locked, at the version the template pins, for a project that
 * has a `biome.json` and pins no Biome (a game made before Biome came through mise, or one that got a
 * `biome.json` since); `edited` is mise.toml's text when sync has changed it already. Each is undefined where it needs no change. Locking from the template's own lock keeps
 * the checksums the template recorded, and needs no network.
 */
export function withBiomePin(dir: string, language: Language, edited?: string): { mise?: string; lock?: string } {
	const miseText = edited ?? readText(path.join(dir, "mise.toml"));
	if (miseText === undefined || !hasBiomeConfig(dir) || ownsBiome(dir)) return {};
	const base = templateBase(language);
	const baseMise = readText(path.join(base, "mise.toml")) ?? "";
	const pin = new RegExp(`(?:^#[^\\n]*\\n)*^"${BIOME_TOOL}" = "[^"]+"\\n`, "m").exec(baseMise)?.[0];
	const tools = /(\[tools\]\n(?:.*\n)*?)(\n\[|\n*$)/.exec(miseText);
	if (pin === undefined || tools?.[1] === undefined) return {};
	const out: { mise?: string; lock?: string } = {};
	if (!pinsBiome(tools[1])) {
		out.mise = miseText.replace(tools[0], `${tools[1].replace(/\n*$/, "\n")}${pin}${tools[2]}`);
	}
	const lockFile = path.join(dir, "mise.lock");
	const lock = readText(lockFile);
	const baseLock = readText(path.join(base, "mise.lock"));
	if (lock !== undefined && baseLock !== undefined && (out.mise !== undefined || pinsBiome(tools[1]))) {
		const mine = lockBlocks(lock);
		const block = lockBlocks(baseLock).blocks.find((one) => one.name === BIOME_TOOL);
		if (block !== undefined && !mine.blocks.some((one) => one.name === BIOME_TOOL)) {
			const at = mine.blocks.findIndex((one) => one.name > BIOME_TOOL);
			const blocks = mine.blocks.map((one) => one.text.replace(/\n*$/, "\n"));
			blocks.splice(at < 0 ? blocks.length : at, 0, block.text.replace(/\n*$/, "\n"));
			out.lock = [mine.head.replace(/\n*$/, "\n"), ...blocks].join("\n");
		}
	}
	return out;
}
