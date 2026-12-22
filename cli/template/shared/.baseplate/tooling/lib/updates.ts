// Whether a newer create-baseplate is out than the one the game pins: `mise run doctor` says so,
// `mise run dev` tells the person and the session-start hook the agent, each once a day, with the
// release's main changes from its changelog. Never in CI. npm is asked at most once a day; offline,
// or before the package is on npm, it says nothing. BASEPLATE_NO_UPDATE_CHECK=1 turns it off.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REGISTRY = "https://registry.npmjs.org/create-baseplate/latest";
/** The package's files as published to npm, served by jsDelivr, which npm itself doesn't do. */
const PACKAGE_FILES = "https://cdn.jsdelivr.net/npm/create-baseplate@";
const NEWS_LINES = 3;
/** What the last look found: in git's own folder, which every worktree of the game shares and git never tracks. */
const STATE_FILE = "baseplate-updates.json";

export interface UpdateDeps {
	env: Record<string, string | undefined>;
	now: () => number;
	/** The latest version on npm; throws when npm can't be reached or doesn't have it. */
	latest: () => Promise<string>;
	/** The changelog of that version, as published; throws when it can't be had. */
	changelog: (version: string) => Promise<string>;
	/** git's output in the game, or "" where it fails. */
	git: (args: string[]) => string;
}

interface State {
	checkedAt?: number;
	/** When npm last couldn't be reached: asked again an hour later. */
	failedAt?: number;
	latest?: string;
	/** The last update told to each audience, so each hears of it once a day. */
	told?: Partial<Record<Audience, { version: string; at: number }>>;
	/** The main changes between the pinned version and the latest. */
	news?: { from: string; to: string; lines: string[] };
	newsFailedAt?: number;
}

/** Who a notice is for: the agent, at the start of its session, or the person, in `mise run dev`. */
export type Audience = "agent" | "person";

export interface Update {
	latest: string;
	pinned: string;
	/** The release's main changes, a sentence each, newest first; empty when the changelog couldn't be had. */
	news: string[];
	/** How many more changes the changelog lists. */
	more: number;
}

export const realUpdateDeps = (root: string): UpdateDeps => ({
	env: process.env,
	now: Date.now,
	latest: async () => {
		const response = await fetch(REGISTRY, { signal: AbortSignal.timeout(2000) });
		if (!response.ok) throw new Error(`npm answered ${response.status}`);
		const { version } = (await response.json()) as { version?: unknown };
		if (typeof version !== "string") throw new Error("npm gave no version");
		return version;
	},
	changelog: async (version) => {
		const response = await fetch(`${PACKAGE_FILES}${version}/CHANGELOG.md`, { signal: AbortSignal.timeout(3000) });
		if (!response.ok) throw new Error(`jsDelivr answered ${response.status}`);
		return response.text();
	},
	git: (args) => {
		const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
		return result.status === 0 ? result.stdout : "";
	},
});

const numbers = (version: string) => (version.split(/[-+]/)[0] ?? "").split(".").map(Number);
const prerelease = (version: string) => /^[^-+]*-([^+]+)/.exec(version)?.[1];

/** Whether version `a` is newer than `b`: `0.4.0` is newer than `0.4.0-rc.1`. */
export function isNewer(a: string, b: string): boolean {
	const [x, y] = [numbers(a), numbers(b)];
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const diff = (x[i] ?? 0) - (y[i] ?? 0);
		if (diff !== 0) return diff > 0;
	}
	const [p, q] = [prerelease(a), prerelease(b)];
	if (p === undefined || q === undefined) return p === undefined && q !== undefined;
	return p.localeCompare(q, "en", { numeric: true }) > 0;
}

/**
 * The changelog's sections for the versions after `from`, up to and including `to`, newest first, without
 * the commit each entry names. Undefined when it has none.
 */
export function changesSince(changelog: string, from: string, to: string): string | undefined {
	const sections = changelog.split(/^(?=## )/m).filter((section) => {
		const version = /^## (\S+)/.exec(section)?.[1];
		return version !== undefined && isNewer(version, from) && !isNewer(version, to);
	});
	if (sections.length === 0) return undefined;
	return sections
		.join("")
		.replace(/^- [0-9a-f]{7,40}: /gm, "- ")
		.trim();
}

/** The first sentence of each major and minor change between the versions, newest first. */
export function highlights(changelog: string, from: string, to: string): string[] {
	const changes = changesSince(changelog, from, to) ?? "";
	const lines: string[] = [];
	for (const section of changes.split(/^(?=### )/m)) {
		if (!/^### (Major|Minor) Changes/.test(section)) continue;
		for (const [, entry] of section.matchAll(/^- (.+)$/gm)) {
			const sentence = /^.+?[.!?](?=\s|$)/.exec(entry ?? "")?.[0] ?? entry ?? "";
			lines.push(sentence.length > 160 ? `${sentence.slice(0, 159).trimEnd()}…` : sentence);
		}
	}
	return lines;
}

const stateFile = (root: string, deps: UpdateDeps): string | undefined => {
	const folder = deps.git(["rev-parse", "--git-common-dir"]).trim();
	return folder === "" ? undefined : path.resolve(root, folder, STATE_FILE);
};

const readState = (file: string | undefined): State => {
	try {
		return file === undefined ? {} : (JSON.parse(fs.readFileSync(file, "utf8")) as State);
	} catch {
		return {};
	}
};

const writeState = (file: string | undefined, state: State) => {
	try {
		if (file !== undefined) fs.writeFileSync(file, `${JSON.stringify(state)}\n`);
	} catch {}
};

/**
 * A newer create-baseplate than the game at `root` pins, or undefined. With `once`, an update is found
 * once a day for that audience.
 */
export async function findUpdate(
	root: string,
	deps: UpdateDeps = realUpdateDeps(root),
	options: { once?: Audience } = {},
): Promise<Update | undefined> {
	const { env } = deps;
	if (env.CI || env.GITHUB_ACTIONS || env.BASEPLATE_NO_UPDATE_CHECK === "1") return undefined;
	let pinned: string | undefined;
	try {
		const record = JSON.parse(fs.readFileSync(path.join(root, ".baseplate", "project.json"), "utf8")) as {
			version?: unknown;
		};
		pinned = typeof record.version === "string" ? record.version : undefined;
	} catch {}
	if (pinned === undefined) return undefined;
	const now = deps.now();
	const file = stateFile(root, deps);
	const state = readState(file);
	const due = state.checkedAt === undefined || now - state.checkedAt > DAY;
	if (due && (state.failedAt === undefined || now - state.failedAt > HOUR)) {
		try {
			state.latest = await deps.latest();
			state.checkedAt = now;
			state.failedAt = undefined;
		} catch {
			state.failedAt = now;
		}
		writeState(file, state);
	}
	const latest = state.latest;
	if (latest === undefined || !isNewer(latest, pinned)) return undefined;
	const once = options.once;
	if (once !== undefined) {
		const told = state.told?.[once];
		if (file === undefined || (told?.version === latest && now - told.at <= DAY)) return undefined;
		state.told = { ...state.told, [once]: { version: latest, at: now } };
	}
	const fresh = state.news?.from === pinned && state.news.to === latest;
	if (!fresh && (state.newsFailedAt === undefined || now - state.newsFailedAt > HOUR)) {
		try {
			state.news = { from: pinned, to: latest, lines: highlights(await deps.changelog(latest), pinned, latest) };
			state.newsFailedAt = undefined;
		} catch {
			state.newsFailedAt = now;
		}
	}
	writeState(file, state);
	const lines = state.news?.from === pinned && state.news.to === latest ? state.news.lines : [];
	return { latest, pinned, news: lines.slice(0, NEWS_LINES), more: Math.max(0, lines.length - NEWS_LINES) };
}

export const UPGRADE_COMMAND = "mise run upgrade";

/** Whether a `<file>.baseplate-new` is a merge to finish; else it is Baseplate's whole file, where the game has its own. */
export const isMerge = (waiting: string) => /^<{7} /m.test(waiting);

export const clashAdvice = (file: string, waiting: string) =>
	isMerge(waiting)
		? `${file}: you and Baseplate changed the same lines. ${file}.baseplate-new is the two merged, with those lines between conflict markers: settle them there, then move it over ${file}.`
		: `${file} was there before Baseplate's, and stays as it is: merge what you want of ${file}.baseplate-new into it, then delete ${file}.baseplate-new.`;

export const updateMessage = ({ latest, pinned }: Update) =>
	`create-baseplate ${latest} is out, and this game is on ${pinned}: its tooling, agent files and the tools they run move with it`;

const newsOf = ({ news, more }: Update, indent: string) =>
	news.length === 0
		? ""
		: `\n${indent}What's new:\n${news.map((line) => `${indent}- ${line}`).join("\n")}${more > 0 ? `\n${indent}- and ${more} more` : ""}`;

/** For the agent, at the start of its session, once a day. */
export async function updateNotice(
	root: string,
	deps: UpdateDeps = realUpdateDeps(root),
	options: { once?: Audience } = {},
): Promise<string | undefined> {
	const update = await findUpdate(root, deps, options);
	return update === undefined
		? undefined
		: `${updateMessage(update)}. To move the game, run \`${UPGRADE_COMMAND}\` in it, which syncs, installs and runs the check; review the change with git diff.${newsOf(update, "")}`;
}

/** For the person, as `mise run dev` starts, once a day. Never fails and never holds the session up. */
export function announceUpdate(
	root: string,
	log: (text: string) => void = console.log,
	deps?: UpdateDeps,
): Promise<void> {
	return findUpdate(root, deps ?? realUpdateDeps(root), { once: "person" })
		.then((update) => {
			if (update !== undefined)
				log(
					`↑ create-baseplate ${update.latest} is out; this game is on ${update.pinned}.${newsOf(update, "  ")}\n  To update, ask your agent to update Baseplate, or run ${UPGRADE_COMMAND}.`,
				);
		})
		.catch(() => {});
}
