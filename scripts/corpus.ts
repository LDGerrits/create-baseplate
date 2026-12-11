import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { intoPlace } from "../cli/src/domain/places/multi-place-typescript.ts";

export const CORPUS_DIR = path.resolve(import.meta.dirname, "..", "cli", "corpus");

export type Language = "typescript" | "luau";

export const corpusFlags = (language: Language) => ["--language", language, "--managed", "full"];

const OVERLAY_FILE = "corpus.json";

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

export function applyCorpus(dir: string, language: Language, overlay?: string) {
	const from = path.join(CORPUS_DIR, overlay === undefined ? language : `${language}.${overlay}`);
	fs.cpSync(from, dir, { recursive: true, filter: (file) => path.basename(file) !== OVERLAY_FILE });
	const file = path.join(dir, ".baseplate", "project.json");
	const record = JSON.parse(fs.readFileSync(file, "utf8")) as { rules?: Record<string, boolean> };
	record.rules = { ...record.rules, specs: true, stories: true, e2e: true };
	fs.writeFileSync(file, `${JSON.stringify(record, undefined, "\t")}\n`);
	// A Luau game has no files for Biome and it exits 1 on that; the game's own check says whether the
	// corpus passes.
	spawnSync("mise", ["exec", "--", "biome", "check", "--write", "src"], { cwd: dir, stdio: "ignore" });
}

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

export const corpusTexts = (language: Language): string[] =>
	fs
		.readdirSync(CORPUS_DIR)
		.filter((name) => name === language || name.startsWith(`${language}.`))
		.flatMap((name) => {
			return filesIn(path.join(CORPUS_DIR, name)).map((file) => fs.readFileSync(file, "utf8"));
		});

const filesIn = (dir: string): string[] =>
	fs
		.readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name));

const DOCS_PAGE: Record<Language, string> = { luau: "luau.md", typescript: "roblox-ts.md" };
const CODE = /\.(luau|lua|ts|tsx)$/;

const instructions = (dir: string) => {
	const skills = path.join(dir, ".agents/skills");
	return [
		"AGENTS.md",
		...(fs.existsSync(skills) ? filesIn(skills).filter((file) => file.endsWith(".md")) : []).map((file) =>
			path.relative(dir, file).split(path.sep).join("/"),
		),
	].filter((file) => fs.existsSync(path.join(dir, file)));
};

// A path to a file the game has elsewhere. A path to a file it doesn't have at all is an example.
export function pathsMisplaced(dir: string): string[] {
	const places = fs.existsSync(path.join(dir, "projects")) ? fs.readdirSync(path.join(dir, "projects")) : [];
	const roots = [dir, ...places.map((place) => path.join(dir, "projects", place))];
	const names = new Set(
		roots.flatMap((root) =>
			fs.existsSync(path.join(root, "src")) ? filesIn(path.join(root, "src")).map((file) => path.basename(file)) : [],
		),
	);
	return instructions(dir)
		.sort()
		.flatMap((file) =>
			[...fs.readFileSync(path.join(dir, file), "utf8").matchAll(/`((?:src|projects)\/[\w./-]+\.(?:luau|tsx?))`/g)]
				.map(([, named = ""]) => named)
				.filter((named) => names.has(path.basename(named)))
				.filter((named) => !roots.some((root) => fs.existsSync(path.join(root, named))))
				.map((named) => `${file}: ${named}`),
		);
}

export function examplesMissing(dir: string, language: Language, corpus: string[] = corpusTexts(language)): string[] {
	const listed = (from: string) =>
		fs.existsSync(path.join(dir, from))
			? filesIn(path.join(dir, from)).map((file) => path.relative(dir, file).split(path.sep).join("/"))
			: [];
	const ours = (file: string) => !file.split("/").includes("node_modules");
	const markdown = [
		"AGENTS.md",
		...listed(".agents/skills").filter((file) => file.endsWith(".md")),
		`.baseplate/docs/${DOCS_PAGE[language]}`,
	].filter((file) => ours(file) && fs.existsSync(path.join(dir, file)));
	const code = [...listed("src"), ...listed("tests"), ...listed("projects")]
		.filter((file) => ours(file) && CODE.test(file))
		.map((file) => fs.readFileSync(path.join(dir, file), "utf8"));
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
