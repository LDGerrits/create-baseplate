import fs from "node:fs";
import path from "node:path";
import type { ExistingProject } from "./detect.ts";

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

interface Generated {
	install: Set<string>;
	build: Set<string>;
	check: Set<string>;
}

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
	ownSteps: string[];
	notes: string[];
}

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
