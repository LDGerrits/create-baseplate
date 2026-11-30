import fs from "node:fs";
import path from "node:path";
import { recordIn } from "../../../template/luau/base/.baseplate/tooling/hooks/game.ts";
import { checkOffIn } from "../../../template/luau/base/.baseplate/tooling/scripts/rules.ts";
import { templateBase, templateExtras } from "../../base/template.ts";
import { replaceExact, replaceSection } from "../../base/text-edit.ts";
import type { Language } from "../add-ons/language.ts";
import { manifestOf } from "../add-ons/manifest.ts";
import { type Condition, holds, type Model, modelOf } from "./kit.ts";

/**
 * The game's AGENTS.md is written once, for the starter, and marked for the empty project's share of it:
 *
 * - `<!-- kit -->` on the line after a `## ` heading: the whole section is the kit's, which an empty
 *   project keeps; `<!-- kit when: managed=partial -->` keeps it where the model has that value.
 *   A section without one is the starter's: a starter keeps every section, an empty project none of these.
 * - `<!-- when: tools.wally=true -->` at the end of a line: the line is kept where the condition holds,
 *   in a starter's AGENTS.md too, so a line can have a variant for each case.
 *
 * A condition is `field=value` pairs separated by commas, each a field of the model (`starter`,
 * `generator`, `tools.wally`), a value `true`, `false` or a word.
 */

const SECTION_MARKER = /^<!-- kit(?: when: (.+?))? -->\s*$/;
const LINE_MARKER = /\s*<!-- when: (.+?) -->\s*$/;
const ROGEN_START = "<!-- rogen -->";

/** A condition written as `a=b, c=true`. */
export function parseCondition(text: string): Condition {
	return Object.fromEntries(
		text.split(",").map((pair) => {
			const [field = "", value = ""] = pair.split("=").map((part) => part.trim());
			return [field, value === "true" ? true : value === "false" ? false : value];
		}),
	);
}

interface Block {
	/** The `## ` heading's text; undefined for what comes before the first one. */
	heading: string | undefined;
	lines: string[];
}

function blocksOf(text: string): Block[] {
	const blocks: Block[] = [{ heading: undefined, lines: [] }];
	for (const line of text.replace(/\n+$/, "").split("\n")) {
		const current = blocks.at(-1) as Block;
		const heading = /^## (.+)$/.exec(line)?.[1];
		const joinsRogen = heading !== undefined && current.heading === undefined && current.lines.at(-1) === ROGEN_START;
		if (joinsRogen) {
			current.heading = heading;
			current.lines.push(line);
		} else if (heading !== undefined || line === ROGEN_START) {
			blocks.push({ heading, lines: [line] });
		} else current.lines.push(line);
	}
	return blocks;
}

/** The marker on a block's first line after the heading: undefined when unmarked. */
function markerOf(block: Block): { when: Condition | undefined } | undefined {
	const at = block.lines.findIndex((line) => /^## /.test(line)) + 1;
	const found = SECTION_MARKER.exec(block.lines[at] ?? "");
	return found === null ? undefined : { when: found[1] === undefined ? undefined : parseCondition(found[1]) };
}

/** A block's lines without the section marker, and without the lines whose condition fails, markers stripped. */
const linesOf = (block: Block, model: Model): string[] =>
	block.lines
		.filter((line) => !SECTION_MARKER.test(line))
		.filter((line) => {
			const when = LINE_MARKER.exec(line)?.[1];
			return when === undefined || holds(model, parseCondition(when));
		})
		.map((line) => line.replace(LINE_MARKER, ""));

const BLOCK_START = /^<!-- when: (.+?) -->\s*$/;
const BLOCK_END = /^<!-- end -->\s*$/;

/** Whether a text has markers: a line's `<!-- when: … -->` or a block's. */
export const hasMarkers = (text: string) => /<!-- when: .+? -->/.test(text);

/**
 * A skill's or rule's text for the project the model describes: the lines and blocks whose condition
 * fails are left out and the markers stripped. A block is its own `<!-- when: … -->` line to a
 * `<!-- end -->` line; a line's marker comes at its end, as in AGENTS.md.
 */
export function composeMarked(text: string, model: Model): string {
	const out: string[] = [];
	const open: boolean[] = [];
	for (const line of text.split("\n")) {
		const block = BLOCK_START.exec(line)?.[1];
		if (block !== undefined) {
			open.push(holds(model, parseCondition(block)));
			continue;
		}
		if (BLOCK_END.test(line)) {
			open.pop();
			continue;
		}
		if (!open.every(Boolean)) continue;
		const when = LINE_MARKER.exec(line)?.[1];
		if (when !== undefined && !holds(model, parseCondition(when))) continue;
		out.push(line.replace(LINE_MARKER, ""));
	}
	// A block left out must not leave two blank lines where it was.
	return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** What an empty project's AGENTS.md says that the starter's text can't: written from the project's own files. */
export interface Generated {
	/** Replaces the title and what follows it, up to the first section. */
	intro: string;
	/** Replace the sections of these headings, unmarked or marked. */
	sections: Record<string, string>;
}

/**
 * The AGENTS.md of the project the model describes, from the template's marked one. A starter keeps
 * every section; an empty project keeps the kit's sections whose condition holds, and the lines of
 * them whose condition holds, with `generated`'s intro and sections in place of the starter's.
 */
export function composeAgents(text: string, model: Model, generated: Generated): string {
	const out: string[] = [];
	for (const block of blocksOf(text)) {
		if (model.starter) {
			out.push(linesOf(block, model).join("\n").replace(/\n+$/, ""));
			continue;
		}
		if (block.heading === undefined) {
			if (block.lines.at(-1) !== ROGEN_START) out.push(generated.intro.trim());
			continue;
		}
		const own = generated.sections[block.heading];
		if (own !== undefined) {
			out.push(own.trim());
			continue;
		}
		const marker = markerOf(block);
		if (marker === undefined || !holds(model, marker.when)) continue;
		out.push(linesOf(block, model).join("\n").replace(/\n+$/, ""));
	}
	return `${out.join("\n\n")}\n`;
}

/** The Studio section of the managed add-on points at the starter's components pattern, which an empty project lacks. */
const NO_COMPONENTS = { from: ", or react to tagged instances through the components pattern.", to: "." };

/**
 * Writes the project's AGENTS.md from the template's marked one. A starter has it in `dir` already; an
 * empty project takes it from the language's `base/` and has the notes of the managed choice its model
 * says (Studio keeps the map) applied, where their text is among the sections it keeps.
 */
export function composeAgentsFile(dir: string, language: Language, name: string, into: string = dir) {
	const model = modelOf(dir);
	const file = path.join(into, "AGENTS.md");
	let text = fs.readFileSync(model.starter ? file : path.join(templateBase(language), "AGENTS.md"), "utf8");
	text = composeAgents(text, model, generatedAgents(dir, model, name));
	if (model.adopted) text = adoptedEdits(text, model);
	if (!model.starter && model.managed === "partial") {
		const manifest = manifestOf(language, "managed", "partial");
		const section = manifest?.replaceAgentsSection;
		if (section !== undefined && text.includes(`\n## ${section}\n`)) {
			const own = fs.readFileSync(path.join(templateExtras(language), "managed", "partial", "AGENTS.md"), "utf8");
			text = replaceSection(text, section, own, "AGENTS.md");
		}
		for (const edit of manifest?.replaceText ?? []) {
			if (edit.file === "AGENTS.md" && text.includes(edit.from))
				text = replaceExact(text, edit.from, edit.to, edit.file);
		}
		if (text.includes(NO_COMPONENTS.from)) text = replaceExact(text, NO_COMPONENTS.from, NO_COMPONENTS.to, "AGENTS.md");
	}
	fs.writeFileSync(file, text);
}

/** The conditions a marked AGENTS.md uses, for a test that each names a field of the model. */
export function conditionsIn(text: string): Condition[] {
	const found: Condition[] = [];
	for (const line of text.split("\n")) {
		const section = SECTION_MARKER.exec(line)?.[1];
		const inline = LINE_MARKER.exec(line)?.[1];
		for (const when of [section, inline]) if (when !== undefined) found.push(parseCondition(when));
	}
	return found;
}

/** The text the empty project's intro and "Where code goes" are generated from: its Rojo tree. */
export function generatedAgents(dir: string, model: Model, name: string): Generated {
	return {
		intro: model.adopted ? adoptedIntro(dir, model, name) : introOf(model, name),
		sections: {
			"Where code goes": whereCodeGoes(dir, model),
			Tests: testsOf(model),
			...(model.adopted && model.language === "typescript" ? { Packages: typescriptPackages(model) } : {}),
		},
	};
}

/**
 * What an adopted project's AGENTS.md says in other words than the starter's, where the starter's would be wrong for
 * it: its check lints with ESLint, StyLua and Selene only where the project has their configs.
 */
function adoptedEditsFor(model: Model): [from: string, to: string][] {
	const { stylua, selene, eslint } = model.tools;
	if (model.language === "luau") {
		return [
			[
				"it formats (StyLua), type-checks (luau-lsp), lints (Selene), builds the place, and runs the tests the project has, in a few seconds, and prints only what failed.",
				"it formats and lints with the tools the project configures, type-checks (luau-lsp), builds the place and runs the tests the project has, in a few seconds, and prints only what failed. Its last line names the steps it left out, and why.",
			],
			[
				"`forge`, `rojo`, `stylua`, `selene`, `luau-lsp`",
				`\`forge\`, \`rojo\`, ${stylua ? "`stylua`, " : ""}${selene ? "`selene`, " : ""}\`luau-lsp\``,
			],
			[
				"luau-lsp and Selene catch most mistakes.",
				selene ? "luau-lsp and Selene catch most mistakes." : "luau-lsp catches most mistakes.",
			],
		];
	}
	return [
		[
			"it formats, compiles, lints (applying the fixes ESLint can make), builds the place, and runs the tests the project has, in a few seconds, and prints only what failed.",
			`it formats with the tools the project configures, compiles with rbxtsc, ${eslint ? "lints (applying the fixes ESLint can make), " : ""}builds the place and runs the tests the project has, in a few seconds, and prints only what failed. Its last line names the steps it left out, and why.`,
		],
		[
			"The compiler and ESLint catch the differences (`null`, `.length`, truthiness, `for...in`, JavaScript's globals), and the check names the fix for the ones their messages don't explain.",
			eslint
				? "The compiler and ESLint catch the differences (`null`, `.length`, truthiness, `for...in`, JavaScript's globals), and the check names the fix for the ones their messages don't explain."
				: "The compiler catches the differences (`null`, `.length`, truthiness, `for...in`, JavaScript's globals), and the check names the fix for the ones its messages don't explain.",
		],
	];
}

function adoptedEdits(text: string, model: Model): string {
	return adoptedEditsFor(model).reduce((out, [from, to]) => replaceExact(out, from, to, "AGENTS.md"), text);
}

/** What the record (.baseplate/project.json, or package.json's `baseplate` field in an older game) says of how the project was adopted. */
function adoption(dir: string): { place: string | undefined; off: Record<string, string> } {
	for (const file of [".baseplate/project.json", "package.json"]) {
		try {
			const text = fs.readFileSync(path.join(dir, file), "utf8");
			const record = recordIn(text);
			if (record === undefined) continue;
			return { place: typeof record.place === "string" ? record.place : undefined, off: checkOffIn(text) };
		} catch {}
	}
	return { place: undefined, off: {} };
}

/** The command that adds a package, by package manager. */
export const ADD_PACKAGE = { pnpm: "pnpm add", npm: "npm install", yarn: "corepack yarn add", bun: "bun add" } as const;

/** The intro of a project that existed before Baseplate: what it is, what it was added to, and what is turned off. */
function adoptedIntro(dir: string, model: Model, name: string): string {
	const typescript = model.language === "typescript";
	const { place, off } = adoption(dir);
	const project = model.codeProject ?? "default.project.json";
	const parts = [
		`# ${name}

A Roblox game in ${LANGUAGE_NAME[model.language]} that existed before Baseplate's agent setup was added to it: Rojo syncs the code into Studio from \`${project}\`. ${
			typescript
				? "`rbxtsc` compiles the TypeScript in `src/` to Luau in `out/`, and luau-lsp checks that Luau. `out/` and `include/` are the compiler's output: edit the TypeScript, never them (a hook stops edits there)."
				: "The check type-checks it with luau-lsp against every instance the project mounts, in the mode its `.luaurc` sets (strict is the one to aim for)."
		} The layout of the code, its libraries and its tests are the project's own: follow what it already does, and ask the user before you add a framework.`,
	];
	if (place !== undefined) {
		parts.push(
			`Studio keeps the world in \`${place}\`: Rojo manages only the services \`${project}\` maps, and the rest of the place stays as Studio saved it. A script outside those services stays in the place, where a hook stops you editing it: to change one, ask the user, or move it into a mapped service's folder under \`src/\` with their go-ahead.`,
		);
	}
	if (model.toolManager !== undefined) {
		const manager = model.toolManager.replace(".toml", "");
		parts.push(
			`\`${model.toolManager}\` pins the tools too, for whoever uses ${manager}; a ${manager} shim on the PATH can answer for a tool before mise does, so run tools through mise (\`mise run …\`, or \`mise x -- <tool>\`). To add or update a tool, pin it in \`mise.toml\` and \`${model.toolManager}\` at the same version, then run \`mise lock\` and \`mise install\`; the check fails when the two disagree.`,
		);
	}
	const left = Object.entries(off);
	if (left.length > 0) {
		parts.push(
			`The check leaves out ${left.map(([step, why]) => `\`${step}\` (${why})`).join(", ")}: the project's code failed ${left.length === 1 ? "it" : "them"} when Baseplate was added, so ${left.length === 1 ? "it is" : "they are"} turned off in \`.baseplate/project.json\`'s \`check.off\`, and what ${left.length === 1 ? "it covers isn't" : "they cover aren't"} checked yet. \`mise run check -- --include-off\` runs ${left.length === 1 ? "it" : "them"} to show what ${left.length === 1 ? "it reports" : "they report"}. When asked to fix one, fix what it reports and delete its line from that list; never add a step to it yourself (a hook stops it).`,
		);
	}
	return [...parts, READ_ALONE].join("\n\n");
}

function typescriptPackages(model: Model): string {
	const manager = model.packageManager;
	return `## Packages

The project's packages are ${manager}'s: add one with \`${ADD_PACKAGE[manager]} <name>\` (a roblox-ts package is \`@rbxts/<name>\`), and install them with \`mise run install\`.
If the package's scope is new, such as \`@rbxts-js\`, mount it under \`ReplicatedStorage.rbxts_include.node_modules\` in \`${model.codeProject ?? "default.project.json"}\` and add it to \`typeRoots\` in \`tsconfig.json\`, like the existing scopes.`;
}

/** "Tests", from what the project has: Jest and specs, or what it lacks. */
function testsOf(model: Model): string {
	if (model.jestSpecs) {
		return `## Tests

\`mise run test\` runs the project's specs offline in ree, an emulated Roblox engine, in a few seconds; \`mise run test -- <regex>\` runs those whose path matches, \`-t <name regex>\` one test by name. ree emulates most of the engine, not characters, physics or the real DataStore: say so when a test needs them. Read \`.agents/skills/write-tests/SKILL.md\` before you write a spec.`;
	}
	if (model.hasSpecs) {
		return `## Tests

The project has specs but no Jest in its packages, so the check's \`test\` step fails and prints the lines to add. Tell the user what it takes (Jest, run offline in ree, an emulated Roblox engine) and propose it before you add it.`;
	}
	if (model.hasJest) {
		return `## Tests

The project has Jest but no specs yet: the check says \`test (no specs)\`. Once a \`*.spec\` file exists, \`mise run test\` runs it offline in ree, an emulated Roblox engine, and \`.agents/skills/write-tests/SKILL.md\` says how to write one.`;
	}
	return NO_TESTS;
}

const NO_TESTS = `## Tests

There are no tests yet, and no test framework: the check says \`test (no specs)\`. When the user asks for tests, tell them what it takes (Jest, run offline in ree, an emulated Roblox engine) and propose it before you add any; \`mise run doc testing\` describes how the starter game does it.`;

const LANGUAGE_NAME = { luau: "Luau", typescript: "roblox-ts" } as const;

/** The starter's AGENTS.md says it in its own words, since a project's intro is its own. */
const READ_ALONE =
	"Read this file on its own, before any other: printed with other files in one command, it is cut off in the middle.";

function introOf(model: Model, name: string): string {
	const typescript = model.language === "typescript";
	const checks = typescript
		? "The compiler and ESLint check the TypeScript, and luau-lsp checks the Luau it compiles to."
		: "The check type-checks it with luau-lsp, in strict mode, against every instance the project mounts.";
	return `# ${name}

A Roblox game in ${LANGUAGE_NAME[model.language]}, started empty: Rojo syncs the code into Studio from \`default.project.json\`. ${checks} The layout of \`src/\`, the libraries and the tests are not decided yet: follow what the project already does, and ask the user before you add a framework.

${READ_ALONE}`;
}

const WHAT_SIDE = {
	server: "runs only on the server and is never sent to clients: rules, validation and secrets go here",
	client: "runs only on the player's device, copied into each player",
	shared:
		"runs on both; it can't use `server` or `client` code, and the check fails client-visible code that reaches for `ServerScriptService` or `ServerStorage`",
} as const;

const instanceOf = (instance: string[]) => instance.join(".");

/** "Where code goes", from the folders the project file mounts and what runs where. */
export function whereCodeGoes(dir: string, model: Model): string {
	const typescript = model.language === "typescript";
	const order = ["server", "client", "shared"];
	const mounts = model.mounts
		.filter((mount) => !mount.optional || fs.existsSync(path.join(dir, mount.path)))
		.sort((a, b) => order.indexOf(a.side) - order.indexOf(b.side));
	const list = mounts.map(
		(mount) => `- \`${mount.path}/\`, \`${instanceOf(mount.instance)}\`: ${WHAT_SIDE[mount.side]}.`,
	);
	const shared = mounts.find((mount) => mount.side === "shared");
	const module = shared === undefined ? undefined : firstModule(path.join(dir, shared.path));
	const requireLine = typescript
		? "Import with a relative path, as usual; roblox-ts turns it into a `require`."
		: `Require by instance path, the way \`mise run where <file>\` prints it${
				shared === undefined || module === undefined ? "" : `: \`require(${instanceOf([...shared.instance, module])})\``
			}. Client code reaches other client code from \`script\`.`;
	const suffixes = typescript ? "`.server.ts` and `.client.ts`" : "`.server.luau` and `.client.luau`";
	return `## Where code goes

\`${model.codeProject ?? "default.project.json"}\` maps folders into the game, and a folder's mount decides where its code runs:

${list.join("\n")}

A script that starts on its own is named for its side (${suffixes}); a module is required by the code that needs it. \`mise run where <file>\` prints a file's instance path, side and mount. Name each file after what it holds.

${requireLine}

To add a folder to the game, edit \`${model.codeProject ?? "default.project.json"}\` by hand (nothing writes it), then \`mise run generate\`.

The client is the player's machine: never trust what it sends. The server decides, and checks every request (who may ask, what it costs, how often).`;
}

/** The name of the first module a folder holds, which a script that runs on its own is not. */
function firstModule(folder: string): string | undefined {
	try {
		return fs
			.readdirSync(folder)
			.sort()
			.map((file) => /^(.+)\.luau?$/.exec(file)?.[1])
			.find((name) => name !== undefined && !/\.(server|client)$/.test(name) && name !== "init");
	} catch {
		return undefined;
	}
}
