import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test as nodeTest } from "node:test";

export const CLI = path.resolve(import.meta.dirname, "../dist/index.js");
const temps: string[] = [];
export const tempDir = () => {
	const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "create-baseplate-")));
	temps.push(dir);
	return dir;
};
after(() => {
	for (const dir of temps) fs.rmSync(dir, { recursive: true, force: true });
});
// A person's own git config (hooks, signing, a default branch) stays out of every git the tests start, as on CI.
process.env.GIT_CONFIG_GLOBAL = os.devNull;
process.env.GIT_CONFIG_NOSYSTEM = "1";
// CI has no git identity configured; a person's machine does.
export const GIT_IDENTITY = {
	GIT_AUTHOR_NAME: "Test",
	GIT_AUTHOR_EMAIL: "test@example.com",
	GIT_COMMITTER_NAME: "Test",
	GIT_COMMITTER_EMAIL: "test@example.com",
};
export const recordOf = (dir: string) =>
	JSON.parse(fs.readFileSync(path.join(dir, ".baseplate", "project.json"), "utf8")) as Record<string, any>;
export const saveRecord = (dir: string, record: Record<string, unknown>) =>
	fs.writeFileSync(path.join(dir, ".baseplate", "project.json"), `${JSON.stringify(record, undefined, "\t")}\n`);
export const tasksOf = (dir: string) =>
	["mise.toml", ".baseplate/tooling/tasks.toml"]
		.map((file) => fs.readFileSync(path.join(dir, file), "utf8"))
		.join("\n");
export const GAMES = process.env.CI === "true" || process.env.BASEPLATE_GAME_TESTS === "1";
class GamesOff extends Error {}
export const needGames = () => {
	if (!GAMES) throw new GamesOff("creates a game: CI runs it, or BASEPLATE_GAME_TESTS=1");
};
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
/** Runs the CLI where it should refuse to create a game; since it creates nothing, it runs without the games too. */
export const refused = (cwd: string, ...args: string[]) => createNow(cwd, ...args);
const createNow = (cwd: string, ...args: string[]) =>
	spawnSync(
		"node",
		[CLI, ...args, ...(args.includes("--agents") ? [] : ["--agents", "all"]), "--json", "--no-install"],
		{
			cwd,
			encoding: "utf8",
			env: { ...process.env, ...GIT_IDENTITY },
		},
	);
