import fs from "node:fs";
import path from "node:path";

/**
 * A project adopted before the full kit has the thin one: hooks and scripts in `.agents/`, a generated
 * `check`, `build` and `install` in mise.toml. Its check script is the sign.
 */
export const hasThinKit = (dir: string) => fs.existsSync(path.join(dir, ".agents", "scripts", "check-passed.ts"));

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

const GENERATED_STEP =
	/^(node \.agents\/scripts\/(check-pins|check-passed)\.ts|mise run --quiet build|stylua --check |selene |eslint |prettier --check )/;
const REPLACED_TASKS = new Set(["[tasks.build]", "[tasks.install]", "[tasks.check]"]);
const toolKey = (line: string) => /^\s*("[^"]+"|[\w-]+)\s*=/.exec(line)?.[1];

/** The commands of a task's `run` list that adopt didn't write: the project's own steps. */
function ownSteps(block: string): string[] {
	const list = /run\s*=\s*\[([\s\S]*?)\]/.exec(block)?.[1] ?? "";
	return [...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
		.map((match) => JSON.parse(`"${match[1]}"`) as string)
		.filter((step) => !GENERATED_STEP.test(step));
}

/**
 * The mise.toml of a project adopted with the thin kit, made like a new adoption's (`fresh`): the
 * kit's tasks, settings and environment are the new ones, the project's tools keep their pins
 * (the new kit's tools are added), and its own tasks stay. Steps the project added to the old
 * `check` task go to a task of their own, `project-check`, which the kit's check doesn't run.
 */
export function migrateThinMise(old: string, fresh: string): { text: string; ownSteps: string[] } {
	const oldBlocks = blocksOf(old);
	const oldTools = new Map(
		(oldBlocks.find((block) => block.header === "[tools]")?.text ?? "")
			.split("\n")
			.slice(1)
			.flatMap((line) => {
				const key = toolKey(line);
				return key === undefined ? [] : [[key, line] as const];
			}),
	);
	const freshBlocks = blocksOf(fresh).map((block) => {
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
	const steps = ownSteps(oldBlocks.find((block) => block.header === "[tasks.check]")?.text ?? "");
	const keptOwn = oldBlocks.filter(
		(block) =>
			block.header !== undefined &&
			!["[tools]", "[settings]", "[env]", "[task_config]"].includes(block.header) &&
			!REPLACED_TASKS.has(block.header),
	);
	const projectCheck =
		steps.length === 0
			? []
			: [
					`[tasks.project-check]\ndescription = "The steps this project added to its own check before Baseplate's check replaced it; Baseplate's check doesn't run them"\nrun = [\n${steps.map((step) => `\t${JSON.stringify(step)},`).join("\n")}\n]\n`,
				];
	const text = [
		...freshBlocks.map((block) => block.replace(/\n+$/, "")),
		...keptOwn.map((b) => b.text.replace(/\n+$/, "")),
		...projectCheck.map((b) => b.replace(/\n+$/, "")),
	]
		.join("\n\n")
		.concat("\n");
	return { text, ownSteps: steps };
}
