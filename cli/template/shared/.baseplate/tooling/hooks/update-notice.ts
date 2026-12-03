// Session start: where a newer create-baseplate is out and Renovate doesn't bring it, tells the agent
// to tell the user, once a day (scripts/updates.ts). Never in CI, and never holds up the session for
// long: npm is asked at most once a day, for two seconds at most.
import fs from "node:fs";
import { type UpdateDeps, updateNotice } from "../scripts/updates.ts";
import { projectRoot } from "./project.ts";

export async function sessionNotice(root: string, deps?: UpdateDeps): Promise<string | undefined> {
	const notice = await updateNotice(root, deps, { once: true });
	return notice === undefined ? undefined : `Tell the user, briefly: ${notice}`;
}

if (import.meta.main) {
	let cwd = process.cwd();
	try {
		const payload = JSON.parse(fs.readFileSync(0, "utf8")) as { cwd?: string };
		cwd = payload.cwd ?? cwd;
	} catch {}
	const root = projectRoot(cwd);
	const notice = root === undefined ? undefined : await sessionNotice(root).catch(() => undefined);
	if (notice !== undefined) console.log(notice);
}
