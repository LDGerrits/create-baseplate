import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readRecord, stateId } from "../../cli/template/shared/.baseplate/tooling/lib/fingerprint.ts";
import {
	EMPTY_RECORD,
	emptiesOf,
	ROOT_RECORD,
	scopeOf,
	shorten,
	TEMPLATE_RECORD,
	templatesOf,
} from "../../scripts/repo-check.ts";

let payload: { cwd?: string; stop_hook_active?: boolean } = {};
try {
	payload = JSON.parse(fs.readFileSync(0, "utf8"));
} catch {}

// The session's own checkout, from its folder: in a worktree session, CLAUDE_PROJECT_DIR can name the
// main one.
const git = (...args: string[]) => {
	const run = spawnSync("git", ["-C", payload.cwd ?? ".", ...args], {
		encoding: "utf8",
	});
	return run.status === 0 ? run.stdout : "";
};
const root = git("rev-parse", "--show-toplevel").trim();
if (root === "") process.exit(0);
process.chdir(root);

const failures: { name: string; output: string }[] = [];
const run = (name: string, command: string, args: string[], cwd: string) =>
	new Promise<void>((resolve) => {
		const child = spawn(command, args, { cwd, shell: process.platform === "win32" });
		let output = "";
		child.stdout.on("data", (chunk) => {
			output += chunk;
		});
		child.stderr.on("data", (chunk) => {
			output += chunk;
		});
		child.on("error", () => resolve());
		child.on("close", (status) => {
			if (status !== 0) failures.push({ name, output });
			resolve();
		});
	});

const share = spawnSync(process.execPath, ["scripts/share.ts"], { cwd: root, encoding: "utf8" });
if (share.error === undefined && share.status !== 0)
	failures.push({ name: "node scripts/share.ts", output: `${share.stdout}${share.stderr}` });

const changed = [
	...git("diff", "-z", "--name-only", "HEAD").split("\0"),
	...git("ls-files", "-z", "--others", "--exclude-standard").split("\0"),
].filter((file) => file !== "");

// The template checks run beside the root check; the empty projects' check waits for it, since both
// build cli/dist.
const checks: Promise<void>[] = [];
const rootThenEmpty = async () => {
	if (scopeOf(changed) !== "none") {
		const state = stateId(root, "files");
		if (state === undefined || readRecord(root, ROOT_RECORD) !== state) {
			await run("mise run check", process.execPath, ["scripts/check.ts", "--quiet"], root);
		}
	}
	if (emptiesOf(changed).length > 0) {
		const state = stateId(root, "files");
		if (state === undefined || readRecord(root, EMPTY_RECORD) !== state) {
			await run(
				"the empty projects' check (node scripts/check-empty.ts)",
				process.execPath,
				["scripts/check-empty.ts"],
				root,
			);
		}
	}
};
checks.push(rootThenEmpty());
for (const base of templatesOf(changed)) {
	const dir = path.join(root, base);
	const state = stateId(dir, "files");
	if (state === undefined || readRecord(dir, TEMPLATE_RECORD) !== state)
		checks.push(run(`mise run check in ${base}`, "mise", ["run", "--quiet", "check"], dir));
}
await Promise.all(checks);
if (failures.length === 0) process.exit(0);

const perFailure = Math.floor(2400 / failures.length);
const output = failures.map(({ name, output }) => `${name}:\n${shorten(output, perFailure)}`).join("\n\n");
const names = failures.map(({ name }) => `\`${name}\``).join(" and ");
if (payload.stop_hook_active === true) {
	console.log(JSON.stringify({ systemMessage: `The agent stopped, but ${names} still fails:\n${output}` }));
} else {
	const reason = `${names} fails after your changes. Fix it, or tell the user why it stays failing:\n${output}`;
	console.log(JSON.stringify({ decision: "block", reason }));
}
