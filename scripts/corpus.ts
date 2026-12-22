import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dropToolingTests } from "../cli/src/domain/kit/compose.ts";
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
	format(dir, "src");
}

// A Luau game has no files for Biome and it exits 1 on that; the game's own check says whether the
// corpus passes.
const format = (dir: string, code: string) =>
	spawnSync("mise", ["exec", "--", "biome", "check", "--write", code], { cwd: dir, stdio: "ignore" });

interface Node {
	$path?: string;
	[name: string]: Node | string | undefined;
}

const OWN_NAMES: Record<string, string> = { server: "backend", client: "player", shared: "both" };

/**
 * Gives the game a layout the starter doesn't have: a folder per feature, and names of its own for `src/` and
 * the sides (`code/coins/backend/`), mounted where the code was. The tooling's own tests go: they passed
 * before, and take most of the check's time.
 */
export function intoOwnLayout(dir: string) {
	dropToolingTests(dir);
	const at = (file: string) => path.join(dir, file);
	const edit = (file: string, change: (text: string) => string) =>
		fs.writeFileSync(at(file), change(fs.readFileSync(at(file), "utf8")));
	const features = Object.keys(OWN_NAMES).flatMap((side) =>
		fs
			.readdirSync(at(`src/${side}`), { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => ({ side, name: entry.name })),
	);
	const placed = (file: string) => {
		const [, side = "", name = "", ...rest] = file.split("/");
		const feature = features.some((each) => each.side === side && each.name === name);
		return ["code", ...(feature ? [name, OWN_NAMES[side]] : [OWN_NAMES[side], name]), ...rest].join("/");
	};

	fs.rmSync(at("src/world.d.ts"), { force: true });
	for (const file of filesIn(at("src")).map((each) => path.relative(dir, each).split(path.sep).join("/"))) {
		const to = placed(file);
		fs.mkdirSync(path.dirname(at(to)), { recursive: true });
		fs.renameSync(at(file), at(to));
		if (!/\.tsx?$/.test(file)) continue;
		edit(to, (text) =>
			text
				.replace(/((?:from|import) ")(\.[^"]+)"/g, (_, before: string, specifier: string) => {
					const target = placed(path.posix.join(path.posix.dirname(file), specifier));
					const relative = path.posix.relative(path.posix.dirname(to), target);
					return `${before}${relative.startsWith(".") ? relative : `./${relative}`}"`;
				})
				.replace(
					/addPathsGlob\("src\/(server|client)\//g,
					(_, side: string) => `addPathsGlob("code/**/${OWN_NAMES[side]}/`,
				),
		);
	}
	fs.rmSync(at("src"), { recursive: true });

	const mount = (node: Node) => {
		for (const child of Object.values(node)) if (typeof child === "object") mount(child);
		const [, root, side = ""] = /^(src|out)\/(server|client|shared)$/.exec(node.$path ?? "") ?? [];
		if (root === undefined) return;
		const folder = root === "src" ? "code" : root;
		node.$path = `${folder}/${OWN_NAMES[side]}`;
		for (const { name } of features.filter((each) => each.side === side)) {
			node[name] = { $path: `${folder}/${name}/${OWN_NAMES[side]}` };
		}
	};
	edit("default.project.json", (text) => {
		const project = JSON.parse(text) as { tree: Node };
		mount(project.tree);
		return `${JSON.stringify(project, undefined, "\t")}\n`;
	});
	if (fs.existsSync(at("tsconfig.json"))) edit("tsconfig.json", (text) => text.replaceAll('"src"', '"code"'));
	format(dir, "code");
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
		...listed(".baseplate/docs").filter((file) => file.endsWith(".md")),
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
