// Whether a newer create-baseplate is out than the one the game pins, for a game whose Renovate
// doesn't open the update itself: `mise run doctor` says so, and so does the session-start hook, to
// the agent, once a day. Never in CI. npm is asked at most once a day; offline, or before the package
// is on npm, it says nothing. BASEPLATE_NO_UPDATE_CHECK=1 turns it off.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REGISTRY = "https://registry.npmjs.org/create-baseplate/latest";
/** What the last look found: in git's own folder, which every worktree of the game shares and git never tracks. */
const STATE_FILE = "baseplate-updates.json";

export interface UpdateDeps {
	env: Record<string, string | undefined>;
	now: () => number;
	/** The latest version on npm; throws when npm can't be reached or doesn't have it. */
	latest: () => Promise<string>;
	/** git's output in the game, or "" where it fails. */
	git: (args: string[]) => string;
}

interface State {
	checkedAt?: number;
	/** When npm last couldn't be reached: asked again an hour later. */
	failedAt?: number;
	latest?: string;
	told?: { version: string; at: number };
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

/** Renovate runs for the game: a commit or a branch of its own, wherever its config is. Then it opens the update. */
function renovateRuns(deps: UpdateDeps): boolean {
	return (
		deps.git(["log", "-1", "--format=%h", "--author=renovate"]).trim() !== "" ||
		deps.git(["branch", "-r", "--list", "*/renovate/*"]).trim() !== ""
	);
}

/** Where the state is kept: git's folder, undefined outside a repository. */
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
 * A newer create-baseplate than the game at `root` pins, or undefined. With `once`, a version is found
 * once a day, for the session-start hook.
 */
export async function findUpdate(
	root: string,
	deps: UpdateDeps = realUpdateDeps(root),
	options: { once?: boolean } = {},
): Promise<{ latest: string; pinned: string } | undefined> {
	const { env } = deps;
	if (env.CI || env.GITHUB_ACTIONS || env.BASEPLATE_NO_UPDATE_CHECK === "1") return undefined;
	let pinned: string | undefined;
	try {
		const record = JSON.parse(fs.readFileSync(path.join(root, ".baseplate", "project.json"), "utf8")) as {
			version?: unknown;
		};
		pinned = typeof record.version === "string" ? record.version : undefined;
	} catch {}
	if (pinned === undefined || renovateRuns(deps)) return undefined;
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
	if (options.once) {
		// Without somewhere to remember it, the agent would hear it in every session.
		if (file === undefined || (state.told?.version === latest && now - state.told.at <= DAY)) return undefined;
		writeState(file, { ...state, told: { version: latest, at: now } });
	}
	return { latest, pinned };
}

/** The command that moves a game to the latest create-baseplate. */
export const UPGRADE_COMMAND = "pnpm dlx create-baseplate@latest upgrade";

/** What a newer version means for the game. */
export const updateMessage = ({ latest, pinned }: { latest: string; pinned: string }) =>
	`create-baseplate ${latest} is out, and this game is on ${pinned}: its tooling, agent files and the tools they run move with it`;

/** What to tell about a newer create-baseplate for the game at `root`, with how to move to it, or undefined. */
export async function updateNotice(
	root: string,
	deps: UpdateDeps = realUpdateDeps(root),
	options: { once?: boolean } = {},
): Promise<string | undefined> {
	const update = await findUpdate(root, deps, options);
	return update === undefined
		? undefined
		: `${updateMessage(update)}. To move the game, run \`${UPGRADE_COMMAND}\` in it, which syncs, installs and runs the check; review the change with git diff.`;
}
