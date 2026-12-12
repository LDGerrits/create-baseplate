import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DOCS_DIR } from "../../base/template.ts";

export type Files = Record<string, string>;

// Workflows stay out: pushing one needs a GitHub App with the Workflows permission, which the
// update's workflow doesn't ask for.
const MOVED_SINCE_0_3_0 = [/^CLAUDE\.md$/];
const AGENT_FILES = [
	...MOVED_SINCE_0_3_0,
	/^AGENTS\.md$/,
	/^\.claude\/CLAUDE\.md$/,
	/^\.agents\//,
	/^\.claude\/settings\.json$/,
	/^\.claude\/plugins\//,
	/^\.claude\/rules\//,
	/^\.codex\//,
	/^\.cursor\//,
	/^\.gemini\//,
	/^\.github\/hooks\//,
	/^\.github\/instructions\//,
	/^\.devcontainer\//,
];
const AGENT_FOLDERS = [
	".agents",
	".claude",
	".codex",
	".cursor",
	".gemini",
	".github/hooks",
	".github/instructions",
	".devcontainer",
];

export const TOOLING_DIR = ".baseplate/tooling";

export function readTooling(dir: string): { files: Files; executable: Set<string> } {
	const found = { files: {} as Files, executable: new Set<string>() };
	const root = path.join(dir, TOOLING_DIR);
	if (!fs.existsSync(root)) return found;
	const walk = (folder: string) => {
		for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
			const relative = folder === "" ? entry.name : `${folder}/${entry.name}`;
			if (entry.isDirectory()) {
				if (entry.name !== "node_modules") walk(relative);
				continue;
			}
			const at = path.join(root, relative);
			if (!fs.statSync(at).isFile()) continue;
			found.files[`${TOOLING_DIR}/${relative}`] = fs.readFileSync(at, "utf8");
			if ((fs.statSync(at).mode & 0o111) !== 0) found.executable.add(`${TOOLING_DIR}/${relative}`);
		}
	};
	walk("");
	return found;
}

export const sameTooling = (a: Files, b: Files) =>
	Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([file, text]) => b[file] === text);

export function writeTooling(dir: string, tooling: { files: Files; executable: Set<string> }) {
	const root = path.join(dir, TOOLING_DIR);
	const clear = (folder: string) => {
		if (!fs.existsSync(folder)) return;
		for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
			if (entry.name === "node_modules") continue;
			const at = path.join(folder, entry.name);
			if (entry.isDirectory()) {
				clear(at);
				if (fs.readdirSync(at).length === 0) fs.rmdirSync(at);
			} else fs.rmSync(at, { force: true });
		}
	};
	clear(root);
	const groups = path.join(root, "packages");
	for (const group of fs.existsSync(groups) ? fs.readdirSync(groups) : []) {
		if (!(`${TOOLING_DIR}/packages/${group}/package.json` in tooling.files)) {
			fs.rmSync(path.join(groups, group), { recursive: true, force: true });
		}
	}
	for (const [file, text] of Object.entries(tooling.files)) {
		const at = path.join(dir, file);
		fs.mkdirSync(path.dirname(at), { recursive: true });
		fs.writeFileSync(at, text);
		if (tooling.executable.has(file)) fs.chmodSync(at, 0o755);
	}
}

export const BASE_FILE = ".baseplate/agent-files.json";
export const CLASH_SUFFIX = ".baseplate-new";

export interface Base {
	version: string;
	files: Files;
}

export interface AgentFiles {
	files: Files;
	clashes: string[];
	executable: Set<string>;
}

const isAgentFile = (relative: string) => AGENT_FILES.some((re) => re.test(relative));

export function readAgentFiles(dir: string): AgentFiles {
	const found: AgentFiles = { files: {}, clashes: [], executable: new Set() };
	const visit = (relative: string, entry: fs.Dirent) => {
		if (entry.isDirectory()) {
			if (!fs.existsSync(path.join(dir, relative, ".git")) && relative !== ".claude/worktrees") walk(relative);
		} else if (entry.isFile()) {
			const clashed = relative.endsWith(CLASH_SUFFIX) ? relative.slice(0, -CLASH_SUFFIX.length) : undefined;
			if (clashed !== undefined) {
				if (isAgentFile(clashed)) found.clashes.push(clashed);
			} else if (isAgentFile(relative)) {
				const at = path.join(dir, relative);
				found.files[relative] = fs.readFileSync(at, "utf8");
				if ((fs.statSync(at).mode & 0o111) !== 0) found.executable.add(relative);
			}
		}
	};
	const walk = (folder: string) => {
		for (const entry of fs.readdirSync(path.join(dir, folder), { withFileTypes: true })) {
			visit(`${folder}/${entry.name}`, entry);
		}
	};
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.isFile()) visit(entry.name, entry);
	}
	for (const folder of AGENT_FOLDERS) {
		if (fs.existsSync(path.join(dir, folder)) && fs.statSync(path.join(dir, folder)).isDirectory()) walk(folder);
	}
	return found;
}

export function readBase(dir: string): Base | undefined {
	const file = path.join(dir, BASE_FILE);
	return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Base) : undefined;
}

export function writeBase(dir: string, base: Base) {
	const sorted = Object.fromEntries(Object.entries(base.files).sort(([a], [b]) => (a < b ? -1 : 1)));
	fs.mkdirSync(path.join(dir, path.dirname(BASE_FILE)), { recursive: true });
	fs.writeFileSync(path.join(dir, BASE_FILE), `${JSON.stringify({ ...base, files: sorted }, undefined, "\t")}\n`);
	// ripgrep, and the agent tools built on it, skip what .ignore names.
	fs.writeFileSync(
		path.join(dir, path.dirname(BASE_FILE), ".ignore"),
		`# What create-baseplate sync merges against, and this version's docs (\`mise run doc\` reads them);\n# not for searching.\n${path.basename(BASE_FILE)}\ndocs/\n`,
	);
	const docs = path.join(dir, path.dirname(BASE_FILE), "docs");
	if (fs.existsSync(DOCS_DIR)) {
		fs.rmSync(docs, { recursive: true, force: true });
		copyDocs(DOCS_DIR, docs, languageOf(dir));
	}
}

function languageOf(dir: string): string | undefined {
	try {
		const record = JSON.parse(fs.readFileSync(path.join(dir, path.dirname(BASE_FILE), "project.json"), "utf8")) as {
			language?: unknown;
		};
		return typeof record.language === "string" ? record.language : undefined;
	} catch {
		return undefined;
	}
}

interface DocTopic {
	topic: string;
	languages?: string[];
}

/** A game's docs: the pages that apply in a game of its language, and links to the others point to the website. */
export function copyDocs(from: string, to: string, language: string | undefined) {
	fs.mkdirSync(to, { recursive: true });
	const index = JSON.parse(fs.readFileSync(path.join(from, "topics.json"), "utf8")) as {
		url: string | null;
		topics: DocTopic[];
	};
	const kept = index.topics.filter(
		(topic) => language === undefined || (topic.languages ?? [language]).includes(language),
	);
	const names = new Set(kept.map((topic) => topic.topic));
	for (const { topic } of kept) {
		const text = fs.readFileSync(path.join(from, `${topic}.md`), "utf8");
		const linked = text.replace(/ \(create-baseplate doc ([\w-]+)\)/g, (whole, name: string) =>
			names.has(name) ? whole : index.url === null ? "" : ` (${index.url.replace(/\/$/, "")}/${name}/)`,
		);
		fs.writeFileSync(path.join(to, `${topic}.md`), linked);
	}
	const topics = kept.map(({ languages: _languages, ...rest }) => rest);
	fs.writeFileSync(path.join(to, "topics.json"), `${JSON.stringify({ ...index, topics }, undefined, "\t")}\n`);
}

export function mergeText(ours: string, base: string, theirs: string): string | undefined {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-merge-"));
	try {
		const write = (name: string, text: string) => {
			fs.writeFileSync(path.join(dir, name), text);
			return path.join(dir, name);
		};
		const run = spawnSync(
			"git",
			["merge-file", "-p", write("ours", ours), write("base", base), write("theirs", theirs)],
			{
				encoding: "utf8",
			},
		);
		if (run.error !== undefined) throw run.error;
		return run.status === 0 ? run.stdout : undefined;
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

export interface SyncPlan {
	write: Files;
	remove: string[];
	conflicts: string[];
	base: Files;
}

export function planSync(
	base: Files,
	ours: Files,
	theirs: Files,
	merge: (ours: string, base: string, theirs: string) => string | undefined,
	unmerged: string[] = [],
): SyncPlan {
	const plan: SyncPlan = { write: {}, remove: [], conflicts: [], base: {} };
	const clash = (file: string, theirsText: string) => {
		plan.write[file + CLASH_SUFFIX] = theirsText;
		plan.conflicts.push(file);
		plan.base[file] = theirsText;
	};
	for (const file of [...new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])].sort()) {
		const [b, o, t] = [base[file], ours[file], theirs[file]];
		if (t === undefined) {
			if (o !== undefined && o === b) plan.remove.push(file);
			continue;
		}
		if (o === undefined) {
			if (b === undefined) plan.write[file] = t;
			plan.base[file] = t;
			continue;
		}
		if (o === t || t === b) {
			plan.base[file] = t;
			continue;
		}
		if (b === undefined) {
			clash(file, t);
			continue;
		}
		if (o === b) {
			plan.write[file] = t;
			plan.base[file] = t;
			continue;
		}
		const merged = merge(o, b, t);
		if (merged === undefined) {
			clash(file, t);
		} else {
			if (merged !== o) plan.write[file] = merged;
			plan.base[file] = t;
		}
	}
	for (const file of unmerged) {
		if (plan.conflicts.includes(file)) continue;
		const t = theirs[file];
		if (t === undefined || ours[file] === t) plan.remove.push(file + CLASH_SUFFIX);
		else {
			plan.write[file + CLASH_SUFFIX] = t;
			plan.conflicts.push(file);
		}
	}
	return plan;
}

export const planChanges = (plan: SyncPlan, before: Files) =>
	Object.keys(plan.write).length > 0 ||
	plan.remove.length > 0 ||
	JSON.stringify(Object.entries(plan.base).sort()) !== JSON.stringify(Object.entries(before).sort());

export function applyPlan(dir: string, plan: SyncPlan, executable: Set<string>) {
	for (const [file, text] of Object.entries(plan.write)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
		if (executable.has(file)) fs.chmodSync(path.join(dir, file), 0o755);
	}
	for (const file of plan.remove) {
		fs.rmSync(path.join(dir, file));
		for (let folder = path.dirname(file); folder !== "."; folder = path.dirname(folder)) {
			const at = path.join(dir, folder);
			if (fs.readdirSync(at).length > 0) break;
			fs.rmdirSync(at);
		}
	}
}

export function recordAgentFiles(dir: string, version: string) {
	writeBase(dir, { version, files: readAgentFiles(dir).files });
}
