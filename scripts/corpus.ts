import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rewritePaths } from "../cli/src/domain/layout/rojo-layout.ts";
import { moveSources, rewriteImports } from "../cli/src/domain/layout/sides-first.ts";

export const CORPUS_DIR = path.resolve(import.meta.dirname, "..", "cli", "corpus");

export type Language = "typescript" | "luau";

/** The flags that make the game a corpus goes into: fully managed, since the corpus has a world. */
export const corpusFlags = (language: Language, layout: Layout = "rogen") => [
	"--language",
	language,
	"--managed",
	"full",
	...(layout === "rojo" ? ["--layout", "rojo"] : []),
];

export type Layout = "rogen" | "rojo";

/**
 * Copies the language's corpus over the game in `dir`, replacing the files it has, and turns on the
 * check's rules that are off by default: correct code passes every rule.
 */
export function applyCorpus(dir: string, language: Language, layout: Layout = "rogen") {
	const from = path.join(CORPUS_DIR, language);
	if (layout === "rojo") {
		// The corpus is written in Rogen's layout: it goes into a Rojo game as the layout transform leaves a starter.
		const moved = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-corpus-"));
		fs.cpSync(from, moved, { recursive: true });
		rewriteImports(moved, moveSources(moved));
		for (const entry of fs.readdirSync(path.join(moved, "src"), { recursive: true, withFileTypes: true })) {
			if (!entry.isFile()) continue;
			const file = path.join(entry.parentPath, entry.name);
			fs.writeFileSync(file, rewritePaths(fs.readFileSync(file, "utf8")));
		}
		fs.cpSync(moved, dir, { recursive: true });
		fs.rmSync(moved, { recursive: true, force: true });
	} else fs.cpSync(from, dir, { recursive: true });
	const file = path.join(dir, ".baseplate", "project.json");
	const record = JSON.parse(fs.readFileSync(file, "utf8")) as { rules?: Record<string, boolean> };
	record.rules = { ...record.rules, specs: true, stories: true, e2e: true };
	fs.writeFileSync(file, `${JSON.stringify(record, undefined, "\t")}\n`);
}
