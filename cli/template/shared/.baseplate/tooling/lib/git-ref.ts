// The game as it was at a git ref, for what compares it with the files on disk. Git ignores a roblox-ts game's compiled
// code, so its commits hold none, and a tool that looks for it at a ref takes today's.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tsOption } from "./game.ts";
import { gitEnv } from "./spawn.ts";

interface Place {
	/** The place's folder and its tsconfig, from the game's root. */
	dir: string;
	tsconfig: string;
}

function run(command: string, args: string[], cwd: string, env: Record<string, string> = {}): string {
	const ran = spawnSync(command, args, {
		cwd,
		encoding: "utf8",
		env: gitEnv(env),
		maxBuffer: 64 * 1024 * 1024,
	});
	if (ran.status !== 0) throw new Error(`${ran.stdout ?? ""}${ran.stderr ?? ""}`.trim() || String(ran.error));
	return ran.stdout.trim();
}

/** The commit a ref names. */
export function commitOf(root: string, ref: string): string {
	try {
		return run("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], root);
	} catch {
		throw new Error(`git knows no commit ${ref}`);
	}
}

/** Whether the commit has the file, by its path from the game's root. */
export function holds(root: string, commit: string, file: string): boolean {
	const looked = spawnSync("git", ["cat-file", "-e", `${commit}:./${file.replaceAll("\\", "/")}`], {
		cwd: root,
		env: gitEnv(),
	});
	return looked.status === 0;
}

/**
 * A commit like the ref's that also holds the code its source compiles to, with today's packages. No branch has it, so
 * git clears it away in time, and the same source gives the same commit.
 */
export function compiledCommit(root: string, ref: string, { dir, tsconfig }: Place): string {
	const commit = commitOf(root, ref);
	const temporary = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "baseplate-ref-"));
	try {
		const tree = path.join(temporary, "tree");
		fs.mkdirSync(tree);
		const inCopy = {
			GIT_DIR: run("git", ["rev-parse", "--absolute-git-dir"], root),
			GIT_WORK_TREE: tree,
			GIT_INDEX_FILE: path.join(temporary, "index"),
			// Fixed, so that the commit depends on nothing but what it holds.
			...Object.fromEntries(
				["AUTHOR", "COMMITTER"].flatMap((who) => [
					[`GIT_${who}_NAME`, "baseplate"],
					[`GIT_${who}_EMAIL`, "baseplate"],
					[`GIT_${who}_DATE`, "2000-01-01T00:00:00Z"],
				]),
			),
		};
		const git = (...args: string[]) => run("git", args, tree, inCopy);
		git("read-tree", commit);
		// Without Git LFS, which would download that commit's art, and fails where it can't.
		const lfs = ["process=", "smudge=", "required=false"].flatMap((setting) => ["-c", `filter.lfs.${setting}`]);
		git(...lfs, "checkout-index", "--all");
		const game = path.join(tree, run("git", ["rev-parse", "--show-prefix"], root));
		fs.symlinkSync(path.join(root, "node_modules"), path.join(game, "node_modules"), "junction");
		try {
			const scripts = path.resolve(import.meta.dirname, "../scripts");
			// mise reads the copy's mise.toml only when it's trusted, and shouldn't install the tools of that time.
			const trusted = [process.env.MISE_TRUSTED_CONFIG_PATHS, temporary].filter(Boolean).join(path.delimiter);
			run(process.execPath, [path.join(scripts, "own-task.ts"), "generate:before"], game, {
				MISE_TRUSTED_CONFIG_PATHS: trusted,
				MISE_TASK_RUN_AUTO_INSTALL: "false",
			});
			for (const script of ["game-project.ts", "world-types.ts"])
				if (fs.existsSync(path.join(scripts, script)))
					run(process.execPath, [path.join(scripts, script)], path.join(game, dir));
			run(
				"sloptor",
				["build", "-p", tsconfig, "--rojo", path.join(dir, "default.project.json"), "--includePath", "include"],
				game,
			);
		} catch (error) {
			throw new Error(`the game doesn't compile as it was at ${ref}:\n${(error as Error).message}`);
		}
		// Sloptor notes the temporary folder and the time in this file.
		const out = path.join(game, tsOption(game, tsconfig, "outDir", "out"));
		// The project files too: the code of that time is mounted where it was then.
		const projects = fs.readdirSync(path.join(game, dir)).filter((file) => file.endsWith(".project.json"));
		const added = [out, ...projects.map((file) => path.join(game, dir, file))];
		git("add", "--force", "--", ...added, ":(exclude)*rbxts.copyfiles.json");
		return git("commit-tree", git("write-tree"), "-p", commit, "-m", `${ref}, compiled`);
	} finally {
		fs.rmSync(temporary, { recursive: true, force: true });
	}
}
