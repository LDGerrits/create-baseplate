import fs from "node:fs";
import path from "node:path";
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
export function composeAgentsFile(dir: string, language: Language, name: string) {
	const model = modelOf(dir);
	const file = path.join(dir, "AGENTS.md");
	let text = fs.readFileSync(model.starter ? file : path.join(templateBase(language), "AGENTS.md"), "utf8");
	text = composeAgents(text, model, generatedAgents(dir, model, name));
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
		intro: introOf(model, name),
		sections: { "Where code goes": whereCodeGoes(dir, model), Tests: NO_TESTS },
	};
}

const NO_TESTS = `## Tests

There are no tests yet, and no test framework: the check says \`test (no specs)\`. When the user asks for tests, tell them what it takes (Jest, run offline in ree, an emulated Roblox engine) and propose it before you add any; \`mise run doc testing\` describes how the starter game does it.`;

const LANGUAGE_NAME = { luau: "Luau", typescript: "roblox-ts" } as const;

function introOf(model: Model, name: string): string {
	const typescript = model.language === "typescript";
	const checks = typescript
		? "The compiler and ESLint check the TypeScript, and luau-lsp checks the Luau it compiles to."
		: "The check type-checks it with luau-lsp, in strict mode, against every instance the project mounts.";
	return `# ${name}

A Roblox game in ${LANGUAGE_NAME[model.language]}, started empty: Rojo syncs the code into Studio from \`default.project.json\`. ${checks} The layout of \`src/\`, the libraries and the tests are not decided yet: follow what the project already does, and ask the user before you add a framework.`;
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
