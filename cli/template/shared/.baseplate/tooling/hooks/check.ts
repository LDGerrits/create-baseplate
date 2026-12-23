import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { alreadyPassed, isMarkdown, readRecord, stateId, writeRecord } from "../lib/fingerprint.ts";
import { runFor, spawnSync } from "../lib/spawn.ts";
import { UNFINISHED } from "../lib/unfinished.ts";
import { installPackages } from "./deps.ts";
import { type Payload, readPayload, sessionOf } from "./payload.ts";
import { type Format, formatArg, GENERATED_FOLDERS, projectRoot } from "./project.ts";
import { forgetWrites, mayHaveWritten } from "./written.ts";

const CURSOR_FOLLOW_UPS = 3;
// Every agent tool ends this hook after 180 s, without a word to the agent.
const LIMIT_SECONDS = Number(process.env.BASEPLATE_STOP_HOOK_SECONDS) || 170;
// Claude Code and Copilot end the turn after 8 blocks in a row; Codex and Gemini CLI name no limit.
export const MAX_BLOCKS = 8;

/** The files' tree at the last stop that sent the agent back, how many in a row did, and whether its check finished. */
export const STOP_RECORD = "stop-failed";

export interface FailedStop {
	tree: string;
	blocks: number;
	unfinished: boolean;
}

export function readFailedStop(record: string | undefined): FailedStop | undefined {
	const [tree = "", blocks = "", state] = (record ?? "").split(" ");
	return tree === "" ? undefined : { tree, blocks: Number(blocks) || 1, unfinished: state === "unfinished" };
}

export function wantsCheck(format: Format, payload: Payload): boolean {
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
export function failureOutput(format: Format, output: string, blocks: number): object | undefined {
	if (format !== "cursor" && blocks > MAX_BLOCKS) {
		// Copilot has no message for the user; the agent's own reply has to say it.
		if (format === "copilot") return undefined;
		return { systemMessage: `The agent stopped, but \`mise run check\` still fails:\n${clip(output, 2000)}` };
	}
	return sendBack(
		format,
		`\`mise run check\` fails after your changes. Fix it, or tell the user why it stays failing:\n${clip(output, 6000)}`,
	);
}

function sendBack(format: Format, message: string): object {
	switch (format) {
		case "cursor":
			return { followup_message: message };
		case "gemini":
			return { decision: "deny", reason: message };
		default:
			return { decision: "block", reason: message };
	}
}

/**
 * What to tell when the check didn't finish, which is no failure: the agent asks for its result once. At another
 * stop on the same files the user hears that they aren't checked.
 */
export function unfinishedOutput(
	format: Format,
	{ running, output, told }: { running: boolean; output: string; told: boolean },
): object | undefined {
	if (!told) {
		const how = running
			? `is still running after the ${LIMIT_SECONDS} s this hook has, and goes on by itself`
			: "ran out of time before it finished";
		return sendBack(
			format,
			`\`mise run check\` ${how}. That is no failure: change nothing for it. Run \`mise run check\` before you call your changes checked${running ? "; it waits for this one to end first" : ""}.\n${clip(output, 3000)}`.trim(),
		);
	}
	if (format === "copilot" || format === "cursor") return undefined;
	return { systemMessage: "The agent stopped before `mise run check` finished, so its changes aren't checked yet." };
}

const git = (...args: string[]) => {
	const run = spawnSync("git", args, { encoding: "buffer", maxBuffer: 256 * 1024 * 1024 });
	return run.status === 0 ? run.stdout : Buffer.alloc(0);
};

const lastRun = (root: string) =>
	path.join(os.tmpdir(), `baseplate-check-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`);

function changedSince(root: string, since: number): boolean {
	for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
		const at = path.join(root, entry.name);
		if (entry.isDirectory()) {
			if (!entry.name.startsWith(".") && !GENERATED_FOLDERS.has(entry.name) && changedSince(at, since)) return true;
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
	const payload = readPayload();
	const format = formatArg(process.argv[2]);
	if (!wantsCheck(format, payload)) process.exit(0);

	// The session's own folder: in a worktree session, CLAUDE_PROJECT_DIR still names the main checkout.
	const start = payload.cwd ?? payload.workspace_roots?.[0] ?? process.env.CLAUDE_PROJECT_DIR ?? ".";
	const root = projectRoot(start);
	if (root === undefined) process.exit(0);
	process.chdir(root);
	const session = sessionOf(payload);
	if (!mayHaveWritten(root, session)) process.exit(0);

	const changed = changedFiles().length > 0;
	if (!changed || alreadyPassed(root, "files")) {
		if (changed) console.error("check: passed already on exactly these files; skipped");
		forgetWrites(root, session);
		process.exit(0);
	}
	const last = readFailedStop(readRecord(root, STOP_RECORD));
	const tree = stateId(root, "files");
	const same = tree !== undefined && tree === last?.tree;
	if (same && !last.unfinished) process.exit(0);

	installPackages(root, 120_000);
	const { checkCommands } = await import("../lib/the-check.ts");
	let failure: string | undefined;
	let unfinished: { running: boolean; output: string } | undefined;
	for (const [command = "", ...args] of checkCommands("check")) {
		const check = await runFor(LIMIT_SECONDS - performance.now() / 1000, command, args).catch(() => process.exit(0));
		if (check.status === 0) continue;
		const output = check.output.trim();
		if (check.status === undefined || check.status === UNFINISHED)
			unfinished = { running: check.status === undefined, output };
		else failure = output;
		break;
	}
	const blocks = format !== "cursor" && payload.stop_hook_active === true ? (last?.blocks ?? 0) + 1 : 1;
	if (unfinished !== undefined) {
		if (tree !== undefined) writeRecord(root, STOP_RECORD, `${tree} ${blocks} unfinished`);
		const told = same || (format !== "cursor" && blocks > MAX_BLOCKS);
		const output = unfinishedOutput(format, { ...unfinished, told });
		if (output !== undefined) console.log(JSON.stringify(output));
		process.exit(0);
	}
	fs.writeFileSync(lastRun(root), "");
	forgetWrites(root, session);
	if (failure === undefined) {
		if (last !== undefined) writeRecord(root, STOP_RECORD, "");
		process.exit(0);
	}
	// The check's fixes may have changed the files: the next stop compares with them as they are now.
	const failed = stateId(root, "files") ?? tree;
	if (failed !== undefined) writeRecord(root, STOP_RECORD, `${failed} ${blocks}`);
	const output = failureOutput(format, failure, blocks);
	if (output !== undefined) console.log(JSON.stringify(output));
}
