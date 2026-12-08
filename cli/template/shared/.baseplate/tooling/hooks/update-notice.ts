import fs from "node:fs";
import { type UpdateDeps, updateNotice } from "../lib/updates.ts";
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
