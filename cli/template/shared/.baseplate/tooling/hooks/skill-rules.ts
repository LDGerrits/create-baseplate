// Which skill covers a file, from the path rules in .claude/rules/ (`paths:` in each rule's front
// matter; Cursor's and Copilot's rules repeat them). Claude Code, Cursor and Copilot load a rule
// themselves when the agent works on a matching file. Codex and Gemini CLI have nothing like it, so
// for them the edit hook names the skill the first time in a session the agent writes such a file.
import fs from "node:fs";
import path from "node:path";
import { readPayload, sessionOf, startOf } from "./payload.ts";
import { cacheFile, projectRoot, writeCache } from "./project.ts";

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

export const skillsRead = (command: string): string[] =>
	[...command.matchAll(/(?:\.agents|\.claude)\/skills\/([\w-]+)\/SKILL\.md/g)].map(([, skill = ""]) => skill);

/**
 * The skills the session's transcript shows the agent read, with its file tool (`"file_path":
 * ".../.agents/skills/edit-world/SKILL.md"`) or a shell command. The hook's own notes name skills
 * too, but in a tool's output, not its input, so they don't count.
 */
export function skillsReadIn(transcript: string | undefined): string[] {
	if (transcript === undefined) return [];
	let text: string;
	try {
		text = fs.readFileSync(transcript, "utf8");
	} catch {
		return [];
	}
	const pattern =
		/"(?:file_path|path|absolute_path|command|cmd)"\s*:\s*"[^"]*?(?:\.agents|\.claude)(?:\/|\\\\)skills(?:\/|\\\\)([\w-]+)(?:\/|\\\\)SKILL\.md/g;
	return [...new Set([...text.matchAll(pattern)].map(([, skill = ""]) => skill))];
}

/** Whether a rule's glob covers the file. In `matchesGlob` a `*` leaves out names that start with a dot, so drop those. */
function covers(glob: string, file: string): boolean {
	const undotted = (text: string) => text.replace(/(^|\/)\.(?=[^./])/g, "$1");
	return path.posix.matchesGlob(undotted(file), undotted(glob));
}

/** The skills to name for these files, once a session; a skill the agent just read counts as named. */
export function newSkills(root: string, files: string[], session: string | undefined, read: string[] = []): string[] {
	if (session === undefined || session === "") return [];
	const skills = [
		...read,
		...readRules(root)
			.filter(({ globs }) => files.some((file) => globs.some((glob) => covers(glob, file))))
			.map(({ skill }) => skill),
	];
	if (skills.length === 0) return [];
	const record = recordOf(root, session);
	let named: string[] = [];
	try {
		named = JSON.parse(fs.readFileSync(record, "utf8")) as string[];
	} catch {}
	const fresh = [...new Set(skills)].filter((skill) => !named.includes(skill));
	if (fresh.length > 0) writeCache(record, JSON.stringify([...named, ...fresh]));
	return fresh.filter((skill) => !read.includes(skill));
}

export const skillNote = (skill: string) =>
	`If you haven't read it in this session, read .agents/skills/${skill}/SKILL.md before you go on: it covers the kind of file you just wrote.`;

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
