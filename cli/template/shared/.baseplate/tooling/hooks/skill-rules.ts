// Which skill covers a file, from the path rules in .claude/rules/ (`paths:` in each rule's front
// matter; Cursor's and Copilot's rules repeat them). Claude Code, Cursor and Copilot load a rule
// themselves when their own file tools touch a matching file, which a shell command isn't, and Codex and
// Gemini CLI have nothing like it. So the edit hook names the skill the first time in a session that a shell
// command shows such a file, and the first time the agent writes one without having read the skill.
import fs from "node:fs";
import path from "node:path";
import { readPayload, sessionOf, startOf } from "./payload.ts";
import { cacheFile, projectRoot, writeCache } from "./project.ts";
import { base, placed } from "./shell-words.ts";

export function readRules(root: string): { skill: string; globs: string[] }[] {
	const dir = path.join(root, ".claude", "rules");
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.filter((file) => file.endsWith(".md"))
		.map((file) => {
			const text = fs.readFileSync(path.join(dir, file), "utf8");
			const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
			const globs = [...front.matchAll(/^\s*-\s*"([^"]+)"\s*$/gm)].map(([, glob = ""]) => glob);
			return { skill: path.basename(file, ".md"), globs };
		});
}

const recordOf = (root: string, session: string) =>
	cacheFile(root, path.join("baseplate-skills", `${encodeURIComponent(session)}.json`));

/** `for s in a b; do cat $s; done` as `cat {a,b}`. */
const unlooped = (text: string): string =>
	[...text.matchAll(/\bfor\s+(\w+)\s+in\s+([\w \t-]+?)\s*[;\n]\s*do\b/g)].reduce(
		(all, [, name = "", words = ""]) =>
			all.replace(new RegExp(`\\$(?:${name}\\b|\\{${name}\\})`, "g"), `{${words.split(/\s+/).join(",")}}`),
		text,
	);

/**
 * The skills whose file a command or a path names, also a few at once: `.agents/skills/{build-ui,write-tests}/SKILL.md`,
 * or a loop over their names.
 */
export const skillsRead = (text: string): string[] =>
	[
		...unlooped(text).matchAll(/(?:\.agents|\.claude)[\\/]+skills[\\/]+(?:([\w-]+)|\{([\w,-]+)\})[\\/]+SKILL\.md/g),
	].flatMap(([, one, several = ""]) => one ?? several.split(","));

const SHOWS = /^(cat|head|tail|sed|awk|nl|less|bat|for|get-content|gc|type)$/i;

const unbraced = (word: string): string[] => {
	const [, before = "", options, after = ""] = /^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/s.exec(word) ?? [];
	return options === undefined ? [word] : options.split(",").flatMap((one) => unbraced(before + one + after));
};

/** The project's files that a shell command shows, or loops over. */
export function filesShown(command: string, root: string, start: string): string[] {
	const files = placed(command, start)
		.filter(({ words }) => SHOWS.test(base(words[0] ?? "")))
		.flatMap(({ words, at }) => words.slice(1).flatMap(unbraced).map(at))
		.filter((file) => file !== undefined)
		.filter((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
	return files
		.map((file) => path.relative(root, file).split(path.sep).join("/"))
		.filter((file) => !file.startsWith("../"));
}

const INPUTS = new Set(["file_path", "path", "absolute_path", "command", "cmd"]);

/** What a transcript's tool calls were given. Some tools write a call's arguments as JSON in a string. */
function inputsIn(value: unknown, key = ""): string[] {
	if (typeof value === "string") {
		if (INPUTS.has(key)) return [value];
		return key === "arguments" || key === "toolArgs" ? inputsIn(parsed(value)) : [];
	}
	if (Array.isArray(value)) return value.flatMap((one) => inputsIn(one, key));
	if (typeof value !== "object" || value === null) return [];
	return Object.entries(value).flatMap(([name, one]) => inputsIn(one, name));
}

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

// Claude Code's and Codex's lines for a conversation that was summarized.
const COMPACTED = /"subtype":\s*"compact_boundary"|"type":\s*"compacted"/;

/**
 * The skills the session's transcript shows the agent read since the last compaction, which summarizes away what they
 * said, with its file tool or a shell command. The hook's own notes name skills too, but in a tool's output.
 */
export function skillsReadIn(transcript: string | undefined): string[] {
	if (transcript === undefined) return [];
	let text: string;
	try {
		text = fs.readFileSync(transcript, "utf8");
	} catch {
		return [];
	}
	const lines = text.split("\n");
	const calls = lines
		.slice(lines.findLastIndex((line) => COMPACTED.test(line)) + 1)
		.filter((line) => line.includes("SKILL.md"))
		.map(parsed);
	// A transcript that is one JSON document has no line that is one by itself.
	const all = calls.length > 0 && calls.every((call) => call === undefined) ? [parsed(text)] : calls;
	return [...new Set(all.flatMap((call) => inputsIn(call)).flatMap(skillsRead))];
}

/** Whether a rule's glob covers the file. In `matchesGlob` a `*` leaves out names that start with a dot, so drop those. */
function covers(glob: string, file: string): boolean {
	const undotted = (text: string) => text.replace(/(^|\/)\.(?=[^./])/g, "$1");
	return path.posix.matchesGlob(undotted(file), undotted(glob));
}

/**
 * The skills to name for these files, once a session for those it wrote and once before that for those it only looked
 * at; a skill the agent just read counts as named. Everybody looks at `package.json`, so a rule's glob that is one
 * file's name counts only for what was written.
 */
export function newSkills(
	root: string,
	files: string[],
	session: string | undefined,
	read: string[] = [],
	looked = false,
): string[] {
	if (session === undefined || session === "") return [];
	const matching = readRules(root)
		.filter(({ globs }) =>
			globs.some((glob) => (!looked || glob.includes("*")) && files.some((file) => covers(glob, file))),
		)
		.map(({ skill }) => skill);
	const skills = [...read, ...matching];
	if (skills.length === 0) return [];
	const record = recordOf(root, session);
	let named: string[] = [];
	try {
		named = JSON.parse(fs.readFileSync(record, "utf8")) as string[];
	} catch {}
	const mark = (skill: string) => (looked && !read.includes(skill) ? `${skill}?` : skill);
	const fresh = [...new Set(skills)].filter((skill) => !named.includes(skill) && !named.includes(mark(skill)));
	if (fresh.length > 0) writeCache(record, JSON.stringify([...named, ...fresh.map(mark)]));
	return fresh.filter((skill) => !read.includes(skill));
}

export const skillNote = (skill: string) =>
	`If you haven't read it in this session, read .agents/skills/${skill}/SKILL.md before you go on: it covers the kind of file you just wrote.`;

export const lookedNote = (skill: string) =>
	`Before you change the kind of file you just looked at, read .agents/skills/${skill}/SKILL.md, which covers it.`;

export function forgetSkills(root: string, session: string | undefined) {
	if (session !== undefined && session !== "") fs.rmSync(recordOf(root, session), { force: true });
}

// When the conversation is compacted, what the skills said is summarized away; Claude Code loads its
// own path rules again then, so the skills this hook named are named again too.
if (import.meta.main) {
	const payload = readPayload();
	const root = projectRoot(startOf(payload));
	if (root !== undefined) forgetSkills(root, sessionOf(payload));
}
