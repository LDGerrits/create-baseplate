import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test as nodeTest } from "node:test";

export const CLI = path.resolve(import.meta.dirname, "../dist/index.js");
const temps: string[] = [];
export const tempDir = () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "create-baseplate-"));
	temps.push(dir);
	return dir;
};
after(() => {
	for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});
// CI has no git identity configured; a person's machine does.
export const GIT_IDENTITY = {
	GIT_AUTHOR_NAME: "Test",
	GIT_AUTHOR_EMAIL: "test@example.com",
	GIT_COMMITTER_NAME: "Test",
	GIT_COMMITTER_EMAIL: "test@example.com",
};
/** The record a game keeps of how it was made, `.baseplate/project.json`. */
export const recordOf = (dir: string) =>
	JSON.parse(fs.readFileSync(path.join(dir, ".baseplate", "project.json"), "utf8")) as Record<string, any>;
/** Writes it back, for a test that plays an older game. */
export const saveRecord = (dir: string, record: Record<string, unknown>) =>
	fs.writeFileSync(path.join(dir, ".baseplate", "project.json"), `${JSON.stringify(record, undefined, "\t")}\n`);
/** A game's tasks: the kit's, in .baseplate/tooling/tasks.toml, and any of its own in mise.toml. */
export const tasksOf = (dir: string) =>
	["mise.toml", ".baseplate/tooling/tasks.toml"]
		.map((file) => fs.readFileSync(path.join(dir, file), "utf8"))
		.join("\n");
/**
 * Whether the tests that create whole games run: in CI, or with BASEPLATE_GAME_TESTS=1
 * (`mise run check -- --games`). Elsewhere a test that creates one is skipped, so the check after an
 * edit stays quick; `mise run try` creates real games.
 */
export const GAMES = process.env.CI === "true" || process.env.BASEPLATE_GAME_TESTS === "1";
class GamesOff extends Error {}
/** Skips the test calling it where games are off (see GAMES). */
export const needGames = () => {
	if (!GAMES) throw new GamesOff("creates a game: CI runs it, or BASEPLATE_GAME_TESTS=1");
};
/** node:test's test, which skips a test that creates a game where games are off. */
export const test = ((name: string, ...rest: unknown[]) => {
	const fn = rest.pop() as (t: unknown) => unknown;
	return (nodeTest as (...args: unknown[]) => unknown)(name, ...rest, async (t: { skip: (why: string) => void }) => {
		try {
			return await fn(t);
		} catch (error) {
			if (!(error instanceof GamesOff)) throw error;
			t.skip(error.message);
			return undefined;
		}
	});
}) as typeof nodeTest;
export const create = (cwd: string, ...args: string[]) => {
	needGames();
	return createNow(cwd, ...args);
};
const createNow = (cwd: string, ...args: string[]) =>
	// Every agent tool, whichever this machine has installed, so the games are the same everywhere.
	spawnSync(
		"node",
		[CLI, ...args, ...(args.includes("--agents") ? [] : ["--agents", "all"]), "--json", "--no-install"],
		{
			cwd,
			encoding: "utf8",
			env: { ...process.env, ...GIT_IDENTITY },
		},
	);
