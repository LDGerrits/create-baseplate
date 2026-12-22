import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { alreadyPassed, isMarkdown, readRecord, stateId, writeRecord } from "../lib/fingerprint.ts";
import { runWithin, spawnSync } from "../lib/spawn.ts";
import { installPackages } from "./deps.ts";
import { type Format, formatArg, projectRoot } from "./project.ts";
import { tookWrites } from "./written.ts";

export interface StopPayload {
	cwd?: string;
	stop_hook_active?: boolean; // Claude Code, Codex, Copilot and Gemini CLI: this stop already continued once
	status?: string; // Cursor: "completed", "aborted" (the user pressed Stop) or "error"
	loop_count?: number; // Cursor: follow-ups so far
	workspace_roots?: string[]; // Cursor
}

const CURSOR_FOLLOW_UPS = 3;
// Every agent tool ends this hook after 180 s, without a word to the agent, and leaves the check running.
const LIMIT_SECONDS = 170;
// Claude Code and Copilot end the turn after 8 blocks in a row; Codex and Gemini CLI name no limit.
export const MAX_BLOCKS = 8;

/** The files' tree at the last stop whose check failed, and how many stops in a row it sent back. */
export const STOP_RECORD = "stop-failed";

export interface FailedStop {
	tree: string;
	blocks: number;
}

export function readFailedStop(record: string | undefined): FailedStop | undefined {
	const [tree = "", blocks = ""] = (record ?? "").split(" ");
	return tree === "" ? undefined : { tree, blocks: Number(blocks) || 1 };
}

export function wantsCheck(format: Format, payload: StopPayload): boolean {
	if (format !== "cursor") return true;
	// Only a finished turn: after Stop or an error, a follow-up would start the agent again.
	return payload.status === "completed" && (payload.loop_count ?? 0) < CURSOR_FOLLOW_UPS;
}

function clip(output: string, max: number): string {
	if (output.length <= max) return output;
	const tail = Math.floor(max / 5);
	return `${output.slice(0, max - tail)}\n…\n${output.slice(-tail)}`;
}

/**
 * What to tell the agent when the check fails: it is sent back to fix it, as long as it changes the
 * files between stops (a stop on the same files as a failed one is let through before the check runs),
 * up to `MAX_BLOCKS` stops in a row.
 */
export function failureOutput(
	format: Format,
	output: string,
	{ wrote, blocks }: { wrote: boolean; blocks: number },
): object | undefined {
	if (format !== "cursor" && blocks > MAX_BLOCKS) {
		// Copilot has no message for the user; the agent's own reply has to say it.
		if (format === "copilot") return undefined;
		return { systemMessage: `The agent stopped, but \`mise run check\` still fails:\n${clip(output, 2000)}` };
	}
	const message = wrote
		? `\`mise run check\` fails after your changes. Fix it, or tell the user why it stays failing:\n${clip(output, 6000)}`
		: `\`mise run check\` fails, on files you haven't changed since you last stopped. Tell the user what fails, or fix it if they asked you to:\n${clip(output, 6000)}`;
	switch (format) {
		case "cursor":
			return { followup_message: message };
		case "gemini":
			return { decision: "deny", reason: message };
		default:
			return { decision: "block", reason: message };
	}
}

const git = (...args: string[]) => {
	const run = spawnSync("git", args, { encoding: "buffer", maxBuffer: 256 * 1024 * 1024 });
	return run.status === 0 ? run.stdout : Buffer.alloc(0);
};

const lastRun = (root: string) =>
	path.join(os.tmpdir(), `baseplate-check-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`);
const SKIPPED = new Set([
	"node_modules",
	"out",
	"include",
	"build",
	"dist",
	"Packages",
	"ServerPackages",
	"DevPackages",
]);

function changedSince(root: string, since: number): boolean {
	for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
		const at = path.join(root, entry.name);
		if (entry.isDirectory()) {
			if (!entry.name.startsWith(".") && !SKIPPED.has(entry.name) && changedSince(at, since)) return true;
		} else if (!isMarkdown(entry.name) && fs.statSync(at).mtimeMs > since) {
			return true;
		}
	}
	return false;
}

export function changedFiles(): string[] {
	if (git("rev-parse", "--is-inside-work-tree").toString("utf8").trim() !== "true") {
		const since = fs.statSync(lastRun(process.cwd()), { throwIfNoEntry: false })?.mtimeMs ?? 0;
		return changedSince(process.cwd(), since) ? ["."] : [];
	}
	return [
		...git("diff", "-z", "--name-only", "--relative", "HEAD").toString("utf8").split("\0"),
		...untracked(),
	].filter((file) => file !== "" && !isMarkdown(file));
}

const untracked = () =>
	git("ls-files", "-z", "--others", "--exclude-standard")
		.toString("utf8")
		.split("\0")
		.filter((file) => file !== "");

if (import.meta.main) {
	let payload: StopPayload = {};
	try {
		payload = JSON.parse(fs.readFileSync(0, "utf8")) as StopPayload;
	} catch {}
	const format = formatArg(process.argv[2]);
	if (!wantsCheck(format, payload)) process.exit(0);

	// The session's own folder: in a worktree session, CLAUDE_PROJECT_DIR still names the main checkout.
	const start = payload.cwd ?? payload.workspace_roots?.[0] ?? process.env.CLAUDE_PROJECT_DIR ?? ".";
	const root = projectRoot(start);
	if (root === undefined) process.exit(0);
	process.chdir(root);
	const wrote = tookWrites(root);

	if (changedFiles().length === 0) process.exit(0);
	if (alreadyPassed(root, "files")) {
		console.error("check: passed already on exactly these files; skipped");
		process.exit(0);
	}
	const last = readFailedStop(readRecord(root, STOP_RECORD));
	const tree = stateId(root, "files");
	if (tree !== undefined && tree === last?.tree) process.exit(0);

	installPackages(root, 120_000);
	const { checkCommands } = await import("../lib/the-check.ts");
	let failure: string | undefined;
	for (const [command = "", ...args] of checkCommands("check")) {
		const check = await runWithin(LIMIT_SECONDS - performance.now() / 1000, command, args).catch(() => process.exit(0));
		if (check.status === 0) continue;
		failure =
			check.status === undefined
				? `The check was still running after ${LIMIT_SECONDS} s, so it was stopped: \`mise run check --verbose\` shows which step takes so long.\n${check.output}`.trim()
				: check.output.trim();
		break;
	}
	fs.writeFileSync(lastRun(root), "");
	if (failure === undefined) {
		if (last !== undefined) writeRecord(root, STOP_RECORD, "");
		process.exit(0);
	}
	// The check's fixes may have changed the files: the next stop compares with them as they are now.
	const failed = stateId(root, "files") ?? tree;
	const blocks = format !== "cursor" && payload.stop_hook_active === true ? (last?.blocks ?? 0) + 1 : 1;
	if (failed !== undefined) writeRecord(root, STOP_RECORD, `${failed} ${blocks}`);
	const output = failureOutput(format, failure, { wrote, blocks });
	if (output !== undefined) console.log(JSON.stringify(output));
}
