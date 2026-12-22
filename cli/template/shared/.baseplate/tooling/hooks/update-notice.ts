// At the start of an agent's session: asks the agent to tell the user of a newer create-baseplate, once
// a day. Each tool takes the text its own way.
import { type UpdateDeps, updateNotice } from "../lib/updates.ts";
import { readPayload, startOf } from "./payload.ts";
import { contextOutput, formatArg, projectRoot } from "./project.ts";

export async function sessionNotice(root: string, deps?: UpdateDeps): Promise<string | undefined> {
	const notice = await updateNotice(root, deps, { once: "agent" });
	return notice === undefined ? undefined : `Tell the user, briefly: ${notice}`;
}

/** What the tool reads as context: Claude Code and Codex take plain text, the others a JSON field. */
export function sessionOutput(tool: string | undefined, notice: string): string {
	const format = formatArg(tool);
	return format === "claude" ? notice : JSON.stringify(contextOutput(format, "SessionStart", notice));
}

if (import.meta.main) {
	const root = projectRoot(startOf(readPayload()));
	const notice = root === undefined ? undefined : await sessionNotice(root).catch(() => undefined);
	if (notice !== undefined) console.log(sessionOutput(process.argv[2], notice));
}
