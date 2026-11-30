import fs from "node:fs";
import path from "node:path";
import type { ExistingProject } from "./detect.ts";

/**
 * A project adopted before the full kit has the thin one: hooks and scripts in `.agents/`, a generated
 * `check`, `build` and `install` in mise.toml. Its check script is the sign: `check-passed.ts` with
 * the agent setup, `check-pins.ts` alone with `--tools-only`.
 */
export const hasThinKit = (dir: string) =>
	!fs.existsSync(path.join(dir, ".baseplate", "tooling")) &&
	["check-passed.ts", "check-pins.ts"].some((file) => fs.existsSync(path.join(dir, ".agents", "scripts", file)));

interface Block {
	header: string | undefined;
	text: string;
}

function blocksOf(text: string): Block[] {
	const starts = [...text.matchAll(/^\[.*$/gm)].map((match) => match.index ?? 0);
	const cuts = [0, ...starts.filter((at) => at > 0), text.length];
	return cuts.slice(0, -1).map((from, i) => {
		const part = text.slice(from, cuts[i + 1]);
		return { header: part.startsWith("[") ? (part.split("\n")[0] ?? "").trim() : undefined, text: part };
	});
}

const toolKey = (line: string) => /^\s*("[^"]+"|[\w-]+)\s*=/.exec(line)?.[1];

/** The `key = value` entries of a table, each with the lines it spans (an array can run over several). */
function entriesOf(block: string): { key: string; text: string }[] {
	const entries: { key: string; text: string }[] = [];
	let open: { key: string; lines: string[]; depth: number } | undefined;
	const depthOf = (line: string) =>
		[...line.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "")].reduce(
			(sum, char) => sum + (char === "[" || char === "{" ? 1 : char === "]" || char === "}" ? -1 : 0),
			0,
		);
	for (const line of block.split("\n").slice(1)) {
		if (open !== undefined) {
			open.lines.push(line);
			open.depth += depthOf(line);
		} else {
			const key = /^\s*("[^"]+"|[\w.-]+)\s*=/.exec(line)?.[1];
			if (key === undefined) continue;
			open = { key, lines: [line], depth: depthOf(line) };
		}
		if (open.depth <= 0) {
			entries.push({ key: open.key, text: open.lines.join("\n") });
			open = undefined;
		}
	}
	return entries;
}

const word = (file: string) => (/^[\w./@+-]+$/.test(file) ? file : `"${file.replaceAll('"', '\\"')}"`);

/** What the thin kit's adopt wrote into mise.toml for this project, which the full kit's own tasks replace. */
interface Generated {
	install: Set<string>;
	build: Set<string>;
	check: Set<string>;
}

/**
 * The steps the thin kit's adopt wrote, rebuilt from the project's files as that adopt built them
 * (the code is 0efc45d's `planOf`): a step is Baseplate's only if it is byte for byte one of these.
 */
export function generatedSteps(project: Pick<ExistingProject, "sources" | "projectFile">): Generated {
	const sources = project.sources.map(word).join(" ");
	return {
		install: new Set([
			"npm install",
			"pnpm install",
			"corepack yarn install",
			"bun install",
			"wally install",
			"node .agents/scripts/setup.ts",
		]),
		build: new Set([
			`node -e "require('fs').mkdirSync('build',{recursive:true})"`,
			"rbxtsc",
			`rojo build ${word(project.projectFile ?? "")} --output build/game.rbxl`,
		]),
		check: new Set([
			"node .agents/scripts/check-pins.ts",
			"mise run --quiet build",
			"node .agents/scripts/check-passed.ts",
			`stylua --check ${sources}`,
			`selene ${sources}`,
			`eslint ${sources}`,
			`eslint --ext .ts,.tsx ${sources}`,
			`prettier --check ${sources}`,
		]),
	};
}

/** The thin kit's `[settings]` and `[env]` lines, which the full kit writes its own version of. */
const GENERATED_ENTRIES: Record<string, Record<string, string>> = {
	"[settings]": {
		locked: "locked = true",
		lockfile_platforms:
			'lockfile_platforms = ["linux-x64", "linux-arm64", "macos-arm64", "macos-x64", "windows-x64", "windows-arm64"]',
	},
	"[env]": { "_.path": '_.path = ["{{config_root}}/node_modules/.bin"]' },
};

const GENERATED_DESCRIPTIONS: Record<string, RegExp> = {
	install: /^Install the packages and set up this clone; safe to rerun$/,
	build: /^Build the place from .+ to build\/game\.rbxl(, compiling the TypeScript first)?$/,
	check: /^The one command to run after every change: .*create-baseplate wrote these steps from the project's files/,
};

/** The commands of a task's `run`, whether a string or a list. */
function stepsOf(entry: string | undefined): string[] {
	if (entry === undefined) return [];
	const value = entry.slice(entry.indexOf("=") + 1).trim();
	if (!value.startsWith("["))
		return [...value.matchAll(/^"((?:[^"\\]|\\.)*)"$|^'([^']*)'$/g)].map(
			(m) => m[2] ?? (JSON.parse(`"${m[1]}"`) as string),
		);
	return [...value.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((m) => m[2] ?? (JSON.parse(`"${m[1]}"`) as string));
}

export interface Migrated {
	text: string;
	/** The steps the project added to the thin kit's check, which `project-check` holds now. */
	ownSteps: string[];
	/** One line for each thing of the project's that moved or stayed, for the user. */
	notes: string[];
}

/**
 * The mise.toml of a project adopted with the thin kit, made like a new adoption's (`fresh`): the
 * kit's tasks and tools are the new ones, the project's tools keep their pins (the new kit's tools
 * are added), its own tasks stay, and so do the keys of `[env]` and `[settings]` it set itself (a key
 * counts as Baseplate's only when it is what the thin kit wrote). In the thin kit's `check`, `build`
 * and `install` tasks, a step counts as Baseplate's only when it is what that adopt wrote; the
 * project's own go to `project-check`, `project-build` and `project-install`, which the kit's tasks
 * don't run.
 */
export function migrateThinMise(
	old: string,
	fresh: string,
	project: Pick<ExistingProject, "sources" | "projectFile"> = { sources: [], projectFile: undefined },
): Migrated {
	const oldBlocks = blocksOf(old);
	const generated = generatedSteps(project);
	const notes: string[] = [];
	const oldTools = new Map(
		(oldBlocks.find((block) => block.header === "[tools]")?.text ?? "")
			.split("\n")
			.slice(1)
			.flatMap((line) => {
				const key = toolKey(line);
				return key === undefined ? [] : [[key, line] as const];
			}),
	);
	const mergeTable = (block: Block): string => {
		const mine = oldBlocks.find((one) => one.header === block.header);
		if (mine === undefined || block.header === undefined) return block.text;
		const theirs = GENERATED_ENTRIES[block.header] ?? {};
		const kept = entriesOf(mine.text).filter((entry) => entry.text.trim() !== theirs[entry.key]);
		if (kept.length === 0) return block.text;
		const have = new Map(entriesOf(block.text).map((entry) => [entry.key, entry]));
		let text = block.text.replace(/\n+$/, "");
		for (const entry of kept) {
			const same = have.get(entry.key);
			if (same === undefined) text += `\n${entry.text}`;
			else if (same.text.trim() !== entry.text.trim()) text = text.replace(same.text, () => entry.text);
			else continue;
			notes.push(`kept your ${block.header} ${entry.key}`);
		}
		return `${text}\n\n`;
	};
	const freshBlocks = blocksOf(fresh).map((block) => {
		if (block.header === "[settings]" || block.header === "[env]") return mergeTable(block);
		if (block.header !== "[tools]") return block.text;
		const seen = new Set<string>();
		const lines = block.text
			.replace(/\n+$/, "")
			.split("\n")
			.map((line) => {
				const key = toolKey(line);
				if (key === undefined) return line;
				seen.add(key);
				return oldTools.get(key) ?? line;
			});
		for (const [key, line] of oldTools) if (!seen.has(key)) lines.push(line);
		return `${lines.join("\n")}\n\n`;
	});
	// A table of the project's the fresh mise.toml lacks altogether (its own [env] or [settings]).
	const freshHeaders = new Set(blocksOf(fresh).map((block) => block.header));
	const extraTables = oldBlocks.filter(
		(block) => (block.header === "[settings]" || block.header === "[env]") && !freshHeaders.has(block.header),
	);
	for (const block of extraTables) notes.push(`kept your ${block.header}`);

	const replaced = ["[tasks.build]", "[tasks.install]", "[tasks.check]"];
	const moved: string[] = [];
	const ownSteps: string[] = [];
	for (const header of replaced) {
		const block = oldBlocks.find((one) => one.header === header);
		if (block === undefined) continue;
		const name = header.slice("[tasks.".length, -1) as "build" | "install" | "check";
		const entries = entriesOf(block.text);
		const steps = stepsOf(entries.find((entry) => entry.key === "run")?.text);
		const own = steps.filter((step) => !generated[name].has(step));
		const others = entries.filter((entry) => entry.key !== "run" && entry.key !== "description");
		const described = /^description\s*=\s*"((?:[^"\\]|\\.)*)"/m.exec(block.text)?.[1];
		const description = described === undefined ? undefined : (JSON.parse(`"${described}"`) as string);
		const ownDescription = description !== undefined && !GENERATED_DESCRIPTIONS[name]?.test(description);
		if (own.length === 0 && others.length === 0) continue;
		if (name === "check") ownSteps.push(...own);
		const lines = [
			`[tasks.project-${name}]`,
			`description = ${JSON.stringify(ownDescription ? description : `The steps this project added to its own ${name} task before Baseplate's replaced it; Baseplate's ${name} doesn't run them`)}`,
			...others.map((entry) => entry.text),
			`run = [\n${own.map((step) => `\t${JSON.stringify(step)},`).join("\n")}\n]`,
		];
		moved.push(lines.join("\n"));
		notes.push(
			`${own.length > 0 ? `your ${name} steps (${own.join("; ")})` : `the settings of your ${name} task`} are in the task project-${name} now; Baseplate's ${name} doesn't run ${own.length > 0 ? "them" : "it"}`,
		);
	}
	const keptOwn = oldBlocks.filter(
		(block) =>
			block.header !== undefined &&
			!["[tools]", "[settings]", "[env]", "[task_config]"].includes(block.header) &&
			!replaced.includes(block.header),
	);
	const text = [
		...freshBlocks.map((block) => block.replace(/\n+$/, "")),
		...extraTables.map((block) => block.text.replace(/\n+$/, "")),
		...keptOwn.map((block) => block.text.replace(/\n+$/, "")),
		...moved,
	]
		.join("\n\n")
		.concat("\n");
	return { text, ownSteps, notes };
}
