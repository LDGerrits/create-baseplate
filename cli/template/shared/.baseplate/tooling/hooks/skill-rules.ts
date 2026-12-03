// Which skill covers a file, from the path rules in .claude/rules/ (`paths:` in each rule's front
// matter; Cursor's and Copilot's rules repeat them). Claude Code, Cursor and Copilot load a rule
// themselves when the agent works on a matching file. Codex and Gemini CLI have nothing like it, so
// for them the edit hook names the skill the first time in a session the agent writes such a file.
import fs from "node:fs";
import path from "node:path";
import type { Payload } from "./guard.ts";
import { projectRoot } from "./project.ts";

export function globPattern(glob: string): RegExp {
	let pattern = "";
	for (let i = 0; i < glob.length; i++) {
		const char = glob[i] ?? "";
		if (glob.startsWith("**/", i)) {
			pattern += "(?:.*/)?";
			i += 2;
		} else if (glob.startsWith("**", i)) {
			pattern += ".*";
			i += 1;
		} else if (char === "*") pattern += "[^/]*";
		else pattern += char.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
	}
	return new RegExp(`^${pattern}$`);
}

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
	path.join(
		root,
		".baseplate",
		"tooling",
		"node_modules",
		".cache",
		"baseplate-skills",
		`${encodeURIComponent(session)}.json`,
	);

/** The skills a shell command reads, as in `cat .agents/skills/build-ui/SKILL.md`. */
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

/** The skills to name for these files, once a session; a skill the agent just read counts as named. */
export function newSkills(root: string, files: string[], session: string | undefined, read: string[] = []): string[] {
	if (session === undefined || session === "") return [];
	const skills = [
		...read,
		...readRules(root)
			.filter(({ globs }) => files.some((file) => globs.some((glob) => globPattern(glob).test(file))))
			.map(({ skill }) => skill),
	];
	if (skills.length === 0) return [];
	const record = recordOf(root, session);
	let named: string[] = [];
	try {
		named = JSON.parse(fs.readFileSync(record, "utf8")) as string[];
	} catch {}
	const fresh = [...new Set(skills)].filter((skill) => !named.includes(skill));
	if (fresh.length > 0) {
		try {
			fs.mkdirSync(path.dirname(record), { recursive: true });
			fs.writeFileSync(record, JSON.stringify([...named, ...fresh]));
		} catch {}
	}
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
	let payload: Payload = {};
	try {
		payload = JSON.parse(fs.readFileSync(0, "utf8")) as Payload;
	} catch {}
	const root = projectRoot(payload.cwd ?? process.cwd());
	const session = payload.session_id;
	if (root !== undefined) forgetSkills(root, session);
}
