import fs from "node:fs";
import path from "node:path";

export const CORPUS_DIR = path.resolve(import.meta.dirname, "..", "cli", "corpus");

export type Language = "typescript" | "luau";

/** The flags that make the game a corpus goes into: fully managed, since the corpus has a world. */
export const corpusFlags = (language: Language) => ["--language", language, "--managed", "full"];

/**
 * Copies the language's corpus over the game in `dir`, replacing the files it has, and turns on the
 * check's rules that are off by default: correct code passes every rule.
 */
export function applyCorpus(dir: string, language: Language) {
	fs.cpSync(path.join(CORPUS_DIR, language), dir, { recursive: true });
	const file = path.join(dir, "package.json");
	const pkg = JSON.parse(fs.readFileSync(file, "utf8")) as { baseplate?: Record<string, unknown> };
	const rules = (pkg.baseplate?.rules ?? {}) as Record<string, boolean>;
	pkg.baseplate = { ...pkg.baseplate, rules: { ...rules, specs: true, stories: true, e2e: true } };
	fs.writeFileSync(file, `${JSON.stringify(pkg, undefined, "\t")}\n`);
}
