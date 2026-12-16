import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { recordFile } from "../cli/template/shared/.baseplate/tooling/lib/fingerprint.ts";

export const SHARED = "shared";
const RECORD = "baseplate-shared.json";
const BASE_RECORDS = ["check-passed", "check-tooling-passed"];

const filesIn = (dir: string): string[] => {
	const listed = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
		cwd: dir,
		encoding: "utf8",
	});
	const files =
		listed.status === 0
			? listed.stdout.split("\0").filter((file) => file !== "" && fs.existsSync(path.join(dir, file)))
			: fs
					.readdirSync(dir, { recursive: true, encoding: "utf8" })
					.map((file) => file.split(path.sep).join("/"))
					.filter((file) => !fs.statSync(path.join(dir, file)).isDirectory());
	for (const file of files) {
		if (fs.lstatSync(path.join(dir, file)).isSymbolicLink()) throw new Error(`${file} in shared/ is a symbolic link`);
	}
	return files.sort();
};

export const isRenovateManaged = (file: string): boolean =>
	/(^|\/)(package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml|cloud-setup\.sh)$/.test(file) ||
	file.startsWith(".github/workflows/");

export const basesIn = (template: string): string[] =>
	fs
		.readdirSync(template, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && fs.existsSync(path.join(template, entry.name, "base")))
		.map((entry) => `${entry.name}/base`)
		.sort();

export const sharedFiles = (template: string): string[] => filesIn(path.join(template, SHARED));

const executable = (file: string) => (fs.statSync(file).mode & 0o111) !== 0;

const copies = (template: string) =>
	basesIn(template).flatMap((base) =>
		sharedFiles(template).map((file) => ({
			from: path.join(template, SHARED, file),
			to: path.join(template, base, file),
			copy: `${base}/${file}`,
		})),
	);

function throughLink(template: string, copy: string) {
	const parts = copy.split("/");
	for (let end = 3; end < parts.length; end++) {
		const at = path.join(template, ...parts.slice(0, end));
		if (fs.existsSync(at) && fs.lstatSync(at).isSymbolicLink())
			throw new Error(`${copy} would be written through the symbolic link ${parts.slice(0, end).join("/")}`);
	}
}

const isStale = ({ from, to }: { from: string; to: string }) =>
	!fs.existsSync(to) ||
	!fs.readFileSync(from).equals(fs.readFileSync(to)) ||
	(process.platform !== "win32" && executable(from) !== executable(to));

export function sourceOf(template: string, file: string): string | undefined {
	const match = /^[^/]+\/base\/(.+)$/.exec(file.split(path.sep).join("/"));
	if (match === null || match[1] === undefined || !fs.existsSync(path.join(template, SHARED, match[1])))
		return undefined;
	return `${SHARED}/${match[1]}`;
}

export function staleCopies(template: string): string[] {
	return copies(template)
		.filter(isStale)
		.map(({ copy }) => copy);
}

/**
 * Deletes the copies of files that left shared/: those the last .gitignore lists, and those this script
 * wrote, since a pull brings the new .gitignore before the script runs and its record of them survives.
 */
function removeOrphanedCopies(
	template: string,
	ignore: string,
	edited: (copy: string) => boolean,
	written: readonly string[],
) {
	const kept: string[] = [];
	const removed: string[] = [];
	const shared = sharedFiles(template);
	const bases = basesIn(template);
	const before = fs.existsSync(ignore) ? fs.readFileSync(ignore, "utf8").split("\n") : [];
	const listed = before.flatMap((line) =>
		line.startsWith("/*/base/") ? bases.map((base) => `${base}/${line.slice("/*/base/".length)}`) : [],
	);
	for (const copy of new Set([...listed, ...written])) {
		const base = bases.find((each) => copy.startsWith(`${each}/`));
		if (base === undefined || shared.includes(copy.slice(base.length + 1))) continue;
		if (!fs.existsSync(path.join(template, copy))) continue;
		if (edited(copy)) {
			kept.push(copy);
			continue;
		}
		fs.rmSync(path.join(template, copy));
		removed.push(copy);
	}
	return { kept, removed };
}

export function share(
	template: string,
	{
		edited,
		wrote,
		previous = [],
	}: { edited: (copy: string) => boolean; wrote?: (copy: string) => void; previous?: readonly string[] },
): { written: string[]; kept: string[]; removed: string[] } {
	const written: string[] = [];
	const kept: string[] = [];
	const removed: string[] = [];
	for (const { from, to, copy } of copies(template).filter(isStale)) {
		throughLink(template, copy);
		if (fs.existsSync(to) && edited(copy)) {
			kept.push(copy);
			continue;
		}
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.copyFileSync(from, to);
		fs.chmodSync(to, fs.statSync(from).mode);
		wrote?.(copy);
		written.push(copy);
	}
	const ignore = path.join(template, ".gitignore");
	const shared = sharedFiles(template);
	const orphans = removeOrphanedCopies(template, ignore, edited, previous);
	kept.push(...orphans.kept);
	removed.push(...orphans.removed);
	const ignored = `# Written by scripts/share.ts: each base's copies of shared/.\n${shared
		.map((file) => `/*/base/${file}\n`)
		.join("")}`;
	if (!fs.existsSync(ignore) || fs.readFileSync(ignore, "utf8") !== ignored) fs.writeFileSync(ignore, ignored);
	return { written, kept, removed };
}

export function gitEdits(template: string) {
	const record = recordFile(template, RECORD);
	let last: Record<string, string> = {};
	try {
		if (record !== undefined) last = JSON.parse(fs.readFileSync(record, "utf8"));
	} catch {}
	// A copy another branch made may be a file git tracks on this one, which is the base's own.
	const tracked = spawnSync("git", ["ls-files", "-z"], {
		cwd: template,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (tracked.status === 0) for (const file of tracked.stdout.split("\0")) delete last[file];
	const hash = (copy: string) =>
		createHash("sha256")
			.update(fs.readFileSync(path.join(template, copy)))
			.digest("hex");
	return {
		previous: Object.keys(last),
		edited: (copy: string) => {
			if (hash(copy) === last[copy]) return false;
			const source = sourceOf(template, copy);
			if (source === undefined) return true;
			const committed = spawnSync("git", ["show", `HEAD:./${source}`], { cwd: template, maxBuffer: 64 * 1024 * 1024 });
			return committed.status !== 0 || !committed.stdout.equals(fs.readFileSync(path.join(template, copy)));
		},
		wrote: (copy: string) => {
			last[copy] = hash(copy);
		},
		save: () => {
			last = Object.fromEntries(Object.entries(last).filter(([copy]) => fs.existsSync(path.join(template, copy))));
			if (record !== undefined) fs.writeFileSync(record, `${JSON.stringify(last, undefined, "\t")}\n`);
		},
	};
}

function forgetPassedChecks(template: string) {
	for (const base of basesIn(template)) {
		for (const name of BASE_RECORDS) {
			const file = recordFile(path.join(template, base), name);
			if (file !== undefined) fs.rmSync(file, { force: true });
		}
	}
}

export function shareTemplate(template: string): void {
	const git = gitEdits(template);
	const { written, kept, removed } = share(template, git);
	git.save();
	if (written.length > 0) {
		forgetPassedChecks(template);
		console.log(
			`Copied ${written.length} file${written.length === 1 ? "" : "s"} of cli/template/shared/ into the bases.`,
		);
	}
	if (removed.length > 0) console.log(`Removed ${removed.length} copies of files that left cli/template/shared/.`);
	if (kept.length > 0) {
		throw new Error(
			`These files are copies of cli/template/shared/, edited in the base. Make the edit in shared/ instead (it is copied to every base), then run \`node scripts/share.ts\`; a copy of a file that left shared/ is yours to delete once its edit is where the file went:\n${kept.map((file) => `  ${file}`).join("\n")}`,
		);
	}
}

if (import.meta.main) {
	try {
		shareTemplate(path.join(import.meta.dirname, "..", "cli", "template"));
	} catch (error) {
		console.error((error as Error).message);
		process.exit(1);
	}
}
