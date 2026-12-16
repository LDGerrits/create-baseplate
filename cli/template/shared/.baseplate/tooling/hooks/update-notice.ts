// At the start of an agent's session: asks the agent to tell the user of a newer create-baseplate, once
// a day. Each tool takes the text its own way.
import fs from "node:fs";
import { type UpdateDeps, updateNotice } from "../lib/updates.ts";
import { projectRoot } from "./project.ts";

export async function sessionNotice(root: string, deps?: UpdateDeps): Promise<string | undefined> {
	const notice = await updateNotice(root, deps, { once: "agent" });
	return notice === undefined ? undefined : `Tell the user, briefly: ${notice}`;
}

/** What the tool reads as context: Claude Code and Codex take plain text, the others a JSON field. */
export function sessionOutput(format: string, notice: string): string {
	switch (format) {
		case "gemini":
			return JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: notice } });
		case "cursor":
			return JSON.stringify({ additional_context: notice });
		case "copilot":
			return JSON.stringify({ additionalContext: notice });
		default:
			return notice;
	}
}

if (import.meta.main) {
	let cwd = process.cwd();
	try {
		const payload = JSON.parse(fs.readFileSync(0, "utf8")) as { cwd?: string };
		cwd = payload.cwd ?? cwd;
	} catch {}
	const root = projectRoot(cwd);
	const notice = root === undefined ? undefined : await sessionNotice(root).catch(() => undefined);
	if (notice !== undefined) console.log(sessionOutput(process.argv[2] ?? "claude", notice));
}
