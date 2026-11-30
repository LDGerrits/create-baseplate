import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";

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
export const create = (cwd: string, ...args: string[]) =>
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
