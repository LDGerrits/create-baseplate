import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rewritePaths } from "../cli/src/domain/layout/rojo-layout.ts";
import { moveSources, rewriteImports } from "../cli/src/domain/layout/sides-first.ts";
import { intoPlace } from "../cli/src/domain/places/multi-place-typescript.ts";

export const CORPUS_DIR = path.resolve(import.meta.dirname, "..", "cli", "corpus");

export type Language = "typescript" | "luau";

/** The flags that make the game a corpus goes into: fully managed, since the corpus has a world. */
export const corpusFlags = (language: Language, layout: Layout = "rogen") => [
	"--language",
	language,
	"--managed",
	"full",
	"--layout",
	layout,
];

export type Layout = "rogen" | "rojo";

/** An add-on overlay's flags: `cli/corpus/<language>.<name>/corpus.json`, `{ "flags": [...] }`. */
const OVERLAY_FILE = "corpus.json";

/**
 * A language's add-on overlays: code an add-on's examples teach, checked in a game made with the
 * overlay's flags, since the corpus's own game has the default add-ons.
 */
export const overlaysOf = (language: Language): { name: string; flags: string[] }[] =>
	fs
		.readdirSync(CORPUS_DIR)
		.filter((name) => name.startsWith(`${language}.`))
		.sort()
		.map((name) => ({
			name: name.slice(language.length + 1),
			flags: (JSON.parse(fs.readFileSync(path.join(CORPUS_DIR, name, OVERLAY_FILE), "utf8")) as { flags: string[] })
				.flags,
		}));

/** A copy of a corpus folder moved as the layout transform moves a starter into Rojo's layout; the caller removes it. */
function inRojoLayout(from: string): string {
	// The corpus is written in Rogen's layout: it goes into a Rojo game as the layout transform leaves a starter.
	const moved = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-corpus-"));
	fs.cpSync(from, moved, { recursive: true, filter: (file) => path.basename(file) !== OVERLAY_FILE });
	rewriteImports(moved, moveSources(moved));
	for (const entry of fs.readdirSync(path.join(moved, "src"), { recursive: true, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const file = path.join(entry.parentPath, entry.name);
		fs.writeFileSync(file, rewritePaths(fs.readFileSync(file, "utf8")));
	}
	return moved;
}

/** The two layouts the corpus is checked in, which CI and `mise run try -- --corpus` both run per language. */
export const CORPUS_LAYOUTS: Layout[] = ["rogen", "rojo"];

/**
 * Copies the language's corpus over the game in `dir`, replacing the files it has, and turns on the
 * check's rules that are off by default: correct code passes every rule. In a Rojo-layout game the
 * moved imports are sorted as the game's Biome sorts them, so the game's check passes on them.
 */
export function applyCorpus(dir: string, language: Language, layout: Layout = "rogen", overlay?: string) {
	const from = path.join(CORPUS_DIR, overlay === undefined ? language : `${language}.${overlay}`);
	if (layout === "rojo") {
		const moved = inRojoLayout(from);
		fs.cpSync(moved, dir, { recursive: true });
		fs.rmSync(moved, { recursive: true, force: true });
	} else fs.cpSync(from, dir, { recursive: true, filter: (file) => path.basename(file) !== OVERLAY_FILE });
	const file = path.join(dir, ".baseplate", "project.json");
	const record = JSON.parse(fs.readFileSync(file, "utf8")) as { rules?: Record<string, boolean> };
	record.rules = { ...record.rules, specs: true, stories: true, e2e: true };
	fs.writeFileSync(file, `${JSON.stringify(record, undefined, "\t")}\n`);
	if (layout === "rojo") {
		// Moving the corpus changes how far its imports reach, which Biome sorts by. A Luau game has no files
		// for Biome and it exits 1 on that; the game's own check says whether the corpus passes.
		spawnSync("mise", ["exec", "--", "biome", "check", "--write", "src"], { cwd: dir, stdio: "ignore" });
	}
}

/** The code examples in Markdown: its TypeScript and Luau blocks. */
export function codeBlocks(markdown: string): string[] {
	return [...markdown.matchAll(/^```(?:tsx|ts|typescript|luau|lua)\n([\s\S]*?)^```$/gm)].map(([, code = ""]) => code);
}

export const codeLines = (code: string) =>
	code
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("//") && !line.startsWith("--"));

export function appearsIn(lines: string[], file: string): boolean {
	const fileLines = file.split("\n").map((line) => line.trim());
	let at = 0;
	for (const line of lines) {
		const found = fileLines.indexOf(line, at);
		if (found === -1) return false;
		at = found + 1;
	}
	return true;
}

/** Every file of a language's corpus and its overlays, in both layouts. */
export const corpusTexts = (language: Language): string[] =>
	fs
		.readdirSync(CORPUS_DIR)
		.filter((name) => name === language || name.startsWith(`${language}.`))
		.flatMap((name) => {
			const from = path.join(CORPUS_DIR, name);
			const moved = inRojoLayout(from);
			try {
				return [...filesIn(from), ...filesIn(moved)].map((file) => fs.readFileSync(file, "utf8"));
			} finally {
				fs.rmSync(moved, { recursive: true, force: true });
			}
		});

const filesIn = (dir: string): string[] =>
	fs
		.readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name));

const DOCS_PAGE: Record<Language, string> = { luau: "luau.md", typescript: "roblox-ts.md" };
const CODE = /\.(luau|lua|ts|tsx)$/;

/**
 * The code examples an agent reads in a created game (its AGENTS.md, its skills and its language's docs
 * page) found neither in the game's own code, which its check compiles, nor in \`corpus\`, which the
 * corpus's games check: an example that would teach code that doesn't compile.
 */
export function examplesMissing(dir: string, language: Language, corpus: string[] = corpusTexts(language)): string[] {
	const listed = (from: string) =>
		fs.existsSync(path.join(dir, from))
			? filesIn(path.join(dir, from)).map((file) => path.relative(dir, file).split(path.sep).join("/"))
			: [];
	const ours = (file: string) => !file.split("/").includes("node_modules");
	const markdown = [
		"AGENTS.md",
		...listed(".agents/skills").filter((file) => file.endsWith("/SKILL.md")),
		`.baseplate/docs/${DOCS_PAGE[language]}`,
	].filter((file) => ours(file) && fs.existsSync(path.join(dir, file)));
	const code = [...listed("src"), ...listed("tests"), ...listed("projects")]
		.filter((file) => ours(file) && CODE.test(file))
		.map((file) => fs.readFileSync(path.join(dir, file), "utf8"));
	// In a multi-place game the skill's examples of a place's UI root moved into the place, as its files did.
	const multiPlace = fs.existsSync(path.join(dir, "projects", "common"));
	const texts = [...code, ...corpus, ...(multiPlace ? corpus.map(intoPlace) : [])];
	return markdown
		.sort()
		.flatMap((file) =>
			codeBlocks(fs.readFileSync(path.join(dir, file), "utf8")).flatMap((block, index) =>
				texts.some((text) => appearsIn(codeLines(block), text))
					? []
					: [`${file}, example ${index + 1}: ${codeLines(block)[0] ?? ""}`],
			),
		);
}
