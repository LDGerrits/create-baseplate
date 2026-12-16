import { spawnSync } from "node:child_process";
import path from "node:path";
import {
	readRecord,
	recordFile,
	stagedFiles,
	stateId,
	writeRecord,
} from "../cli/template/shared/.baseplate/tooling/lib/fingerprint.ts";
import {
	DOCS_RECORD,
	EMPTY_RECORD,
	emptiesOf,
	exportIndex,
	ROOT_RECORD,
	scopeOf,
	shorten,
	templatesOf,
	withoutGitEnv,
} from "./repo-check.ts";
import { sharedFiles } from "./share.ts";

const git = (...args: string[]) => spawnSync("git", args, { encoding: "utf8" });

const top = git("rev-parse", "--show-toplevel").stdout.trim();
if (top === "") process.exit(0);
process.chdir(top);

const staged = stagedFiles(top);
const shared = new Set(sharedFiles(path.join(top, "cli", "template")));
for (const base of templatesOf(staged)) {
	const own = staged.some((file) => file.startsWith(`${base}/`) && !shared.has(file.slice(base.length + 1)));
	if (!own && spawnSync(process.execPath, ["scripts/share.ts"], { stdio: "inherit" }).status !== 0) process.exit(1);
	const hook = own ? ["node", ".baseplate/tooling/scripts/pre-commit.ts"] : ["mise", "run", "--quiet", "ci"];
	const run = spawnSync("mise", ["exec", "--", ...hook], {
		cwd: path.join(top, base),
		...(own ? {} : { env: withoutGitEnv() }),
		encoding: "utf8",
		shell: process.platform === "win32",
	});
	if (run.status !== 0) {
		console.log(`${shorten(`${run.stdout}${run.stderr}`, 4000)}\n✗ pre-commit: ${base}'s check failed`);
		process.exit(1);
	}
}

const stagedAfterTemplateHooks = stagedFiles(top);
const scope = scopeOf(stagedAfterTemplateHooks);
if (scope === "none") {
	console.log("pre-commit: nothing staged that the check reads.");
	process.exit(0);
}
const index = stateId(top, "index");
const onDisk = index !== undefined && stateId(top, "files") === index;
const copy = recordFile(top, "staged-check");
const inPlace = onDisk || index === undefined || copy === undefined;

let linked = false;
let exported = false;
function onStaged(script: string[], copyFlags: (installed: boolean) => string[]): number {
	if (inPlace) return spawnSync(process.execPath, script, { env: withoutGitEnv(), stdio: "inherit" }).status ?? 1;
	if (!exported) {
		linked = exportIndex(top, copy as string).installed;
		exported = true;
	}
	const run = spawnSync(process.execPath, [...script, ...copyFlags(linked)], {
		cwd: copy,
		env: withoutGitEnv(),
		stdio: "inherit",
	});
	return run.status ?? 1;
}

const rootPassed =
	index !== undefined &&
	(readRecord(top, ROOT_RECORD) === index || (scope === "docs" && readRecord(top, DOCS_RECORD) === index));
if (rootPassed) console.log("pre-commit: the check already passed on exactly the staged files.");
else {
	const args = ["scripts/check.ts", "--ci", "--quiet", ...(scope === "docs" ? ["--scope", "docs"] : [])];
	const status = onStaged(args, (installed) => ["--no-record", ...(installed ? ["--no-install"] : [])]);
	if (status !== 0) process.exit(status);
	if (!inPlace && index !== undefined) writeRecord(top, scope === "docs" ? DOCS_RECORD : ROOT_RECORD, index);
}

if (
	emptiesOf(stagedAfterTemplateHooks).length > 0 &&
	(index === undefined || readRecord(top, EMPTY_RECORD) !== index)
) {
	const status = onStaged(["scripts/check-empty.ts"], () => []);
	if (status !== 0) process.exit(status);
	if (!inPlace && index !== undefined) writeRecord(top, EMPTY_RECORD, index);
}
process.exit(0);
