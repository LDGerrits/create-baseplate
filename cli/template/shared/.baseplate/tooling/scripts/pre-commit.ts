// Lint-staged checks only what is staged by setting the rest aside with git's stash. When everything is
// staged there is nothing to set aside, so then it makes no stash: one takes staged files off the disk for a
// moment, under whatever else reads them, and stays behind when the hook is killed.
//
// The stash also deletes a file whose deletion is staged but that is still on disk, such as `.env` after
// `git rm --cached .env`, and lint-staged drops the stash once the check passes. So copy those files first and
// put back any that went missing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commitSkip, stagedFiles, stateId } from "../lib/fingerprint.ts";
import { type Tools, toolsOf } from "../lib/game.ts";
import { type Known, readCheckKnown, readCheckOff } from "../lib/rules.ts";
import { markScripts } from "../lib/script-modes.ts";
import { leftInStash, noteStash } from "../lib/set-aside.ts";
import { checkCommands } from "../lib/the-check.ts";
import { takeMachineTurn } from "../lib/turns.ts";
import { takeFolderTurn } from "./steps.ts";

const quoted = (files: string[]) => files.map((file) => JSON.stringify(file)).join(" ");

// Windows refuses a command line over 8,191 characters, which the first commit's few hundred files
// pass as absolute paths: each command gets paths from here, in groups well under that.
const MAX_LINE = 6000;
const commands = (prefix: string, files: string[]) => {
	const groups: string[][] = [[]];
	let length = prefix.length;
	for (const file of files.map((one) => path.relative(process.cwd(), one).split(path.sep).join("/"))) {
		const last = groups.at(-1) ?? [];
		if (last.length > 0 && length + file.length + 3 > MAX_LINE) {
			groups.push([file]);
			length = prefix.length + file.length + 3;
		} else {
			last.push(file);
			length += file.length + 3;
		}
	}
	return groups.filter((group) => group.length > 0).map((group) => `${prefix} ${quoted(group)}`);
};
const ours = (file: string) => !path.relative(process.cwd(), file).split(path.sep).includes(".baseplate");

/**
 * The formatters' commands for the staged files, leaving alone what the check does: a formatter
 * `check.off` turns off, and a file whose unformatted stretches `check.known` records.
 */
export function formatCommands(
	files: readonly string[],
	{ tools, known, off }: { tools: Pick<Tools, "stylua" | "biome">; known: Known; off: Record<string, string> },
): string[] {
	const present = files.filter((file) => fs.existsSync(file) && ours(file));
	const formats = (step: string, file: string) =>
		!(step in off) && !(path.relative(process.cwd(), file).split(path.sep).join("/") in (known[step] ?? {}));
	return [
		...(tools.stylua
			? commands(
					"stylua",
					present.filter((file) => /\.luau?$/.test(file) && formats("stylua", file)),
				)
			: []),
		...(tools.biome
			? commands(
					"biome check --write --no-errors-on-unmatched --files-ignore-unknown=true",
					present.filter((file) => !/\.luau?$/.test(file) && formats("format", file)),
				)
			: []),
	];
}

const format = (files: readonly string[]) =>
	formatCommands(files, {
		tools: toolsOf(process.cwd()),
		known: readCheckKnown(process.cwd()),
		off: readCheckOff(process.cwd()),
	});

if (import.meta.main) {
	markScripts(process.cwd());
	const tellLeft = () => {
		const left = leftInStash(process.cwd());
		if (left !== undefined) console.error(`pre-commit: ${left}`);
	};
	const skipKnown = () => {
		const skip = commitSkip(process.cwd(), stagedFiles(process.cwd()));
		if (skip === undefined) return;
		console.log(`pre-commit: check skipped: ${skip}.`);
		process.exit(0);
	};
	tellLeft();
	skipKnown();
	// Before anything is set aside, which would change the files under another check here. That one may also have
	// passed on what is staged, or be a commit that was killed since.
	if (await takeFolderTurn()) {
		tellLeft();
		skipKnown();
	}
	await takeMachineTurn();

	const staged = spawnSync("git", ["diff", "--cached", "--name-only", "--relative", "--diff-filter=D", "-z"], {
		encoding: "utf8",
	});
	const kept = staged.stdout.split("\0").filter((file) => file !== "" && fs.existsSync(file));

	const backup = fs.mkdtempSync(path.join(os.tmpdir(), "pre-commit-"));
	for (const file of kept) {
		fs.mkdirSync(path.dirname(path.join(backup, file)), { recursive: true });
		fs.copyFileSync(file, path.join(backup, file));
	}

	const lintStaged = await import("lint-staged").then(
		(module) => module.default,
		(error: Error) => {
			console.error(`pre-commit: couldn't load lint-staged (${error.message}). Run \`mise run install\` first.`);
		},
	);
	const index = stateId(process.cwd(), "index");
	const stash = index === undefined || index !== stateId(process.cwd(), "files");
	const stashGone = stash ? noteStash(process.cwd()) : () => {};
	// Lint-staged puts back what it set aside when it is interrupted, but knows only one signal for that.
	for (const signal of ["SIGTERM", "SIGHUP"] as const) process.on(signal, () => process.emit("SIGINT"));
	const passed =
		lintStaged !== undefined &&
		(await lintStaged({
			config: { "*": [format, () => checkCommands("ci").map((command) => command.join(" "))] },
			stash,
			hideAll: stash,
			diffFilter: "ACMRD",
			quiet: true,
		}).catch((error: Error) => {
			console.error("pre-commit: lint-staged couldn't run:", error);
			return false;
		}));

	stashGone();

	for (const file of kept) {
		if (!fs.existsSync(file)) {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.copyFileSync(path.join(backup, file), file);
		}
	}
	fs.rmSync(backup, { recursive: true, force: true });
	if (!passed)
		console.error(
			"pre-commit: the commit stopped; the check's output, if any, is above. Run `mise run ci` to see it again.",
		);
	process.exit(passed ? 0 : 1);
}
