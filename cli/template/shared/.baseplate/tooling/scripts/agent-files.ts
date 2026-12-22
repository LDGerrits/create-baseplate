import fs from "node:fs";
import path from "node:path";
import { readRecord } from "../lib/game.ts";
import { clashAdvice, isMerge } from "../lib/updates.ts";
import { fetchProblem, runCreateBaseplate } from "./pinned-cli.ts";

const BASE = ".baseplate/agent-files.json";
const check = process.argv.includes("--check");

if (!fs.existsSync(BASE)) process.exit(0);
const baseplate = readRecord() as { version?: string; adopted?: unknown } | undefined;
const pin = baseplate?.version;
const adopted = baseplate?.adopted !== undefined;
const { version } = JSON.parse(fs.readFileSync(BASE, "utf8")) as { version: string };

// Clashes sit beside agent files: in the root and the agent tools' folders, not in an agent's
// worktree under .claude/worktrees, which is a checkout of its own.
const FOLDERS = [
	".",
	".agents",
	".claude",
	".codex",
	".cursor",
	".gemini",
	path.join(".github", "hooks"),
	".devcontainer",
];
const clashes: string[] = [];
const walk = (folder: string, deep: boolean) => {
	if (!fs.existsSync(folder)) return;
	for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
		const at = path.join(folder, entry.name);
		if (entry.isFile() && entry.name.endsWith(".baseplate-new")) clashes.push(at);
		else if (
			deep &&
			entry.isDirectory() &&
			!fs.existsSync(path.join(at, ".git")) &&
			at !== path.join(".claude", "worktrees")
		)
			walk(at, true);
	}
};
const findClashes = () => {
	clashes.length = 0;
	for (const folder of FOLDERS) walk(folder, folder !== ".");
};
findClashes();

let failed = false;
if (pin !== undefined && pin !== version) {
	if (check || process.env.CI) {
		console.log(
			`✗ .baseplate/project.json pins create-baseplate ${pin}, but the agent files are ${version}'s: run \`mise run install\`.`,
		);
		failed = true;
	} else {
		console.log(`Updating the agent files from create-baseplate ${version} to ${pin}`);
		const sync = runCreateBaseplate(pin, ["sync"]);
		findClashes();
		if (sync.error !== undefined || (sync.status !== 0 && clashes.length === 0)) {
			const problem = sync.error ? `Couldn't run create-baseplate@${pin}: ${sync.error.message}` : fetchProblem(pin);
			if (problem !== undefined) console.log(`✗ ${problem}`);
			failed = true;
		}
	}
}
for (const clash of clashes) {
	const waiting = fs.readFileSync(clash, "utf8");
	const advice = clashAdvice(clash.slice(0, -".baseplate-new".length), waiting);
	// A project may keep the file it had before Baseplate as it is.
	const settled = adopted && !isMerge(waiting);
	console.log(settled ? advice : `✗ ${advice}`);
	if (check && !settled) failed = true;
}
process.exit(failed ? 1 : 0);
