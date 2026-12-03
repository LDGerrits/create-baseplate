// Copies cli/template/shared/ into each language's base; `--check` fails on a stale copy instead.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { recordFile } from "./state.ts";

export const SHARED = "shared";
const RECORD = "baseplate-shared.json";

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

// Renovate updates these in each base, never in shared/.
export const isRenovateManaged = (file: string): boolean =>
	/(^|\/)(package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml|cloud-setup\.sh)$/.test(file) ||
	file.startsWith(".github/workflows/");

/** The languages' bases in a template folder, as `<language>/base`. */
export const basesIn = (template: string): string[] =>
	fs
		.readdirSync(template, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && fs.existsSync(path.join(template, entry.name, "base")))
		.map((entry) => `${entry.name}/base`)
		.sort();

/** The files in shared/, relative to it. */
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

// A copy whose path runs through a link in its base would overwrite the link's target.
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

/** The bases' copies of shared/ that are missing or differ from it, as `<language>/base/<file>`. */
export function staleCopies(template: string): string[] {
	return copies(template)
		.filter(isStale)
		.map(({ copy }) => copy);
}

export function share(
	template: string,
	{ edited, wrote }: { edited: (copy: string) => boolean; wrote?: (copy: string) => void },
): { written: string[]; kept: string[] } {
	const written: string[] = [];
	const kept: string[] = [];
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
	return { written, kept };
}

// A copy was edited in its base when it is neither HEAD's nor what this script last wrote there.
function gitEdits(template: string) {
	const record = recordFile(template, RECORD);
	let last: Record<string, string> = {};
	try {
		if (record !== undefined) last = JSON.parse(fs.readFileSync(record, "utf8"));
	} catch {}
	const blob = (args: string[]) => {
		const run = spawnSync("git", args, { cwd: template, encoding: "utf8" });
		return run.status === 0 ? run.stdout.trim() : undefined;
	};
	return {
		edited: (copy: string) => {
			const now = blob(["hash-object", "--", copy]);
			return now !== blob(["rev-parse", "--verify", "--quiet", `HEAD:./${copy}`]) && now !== last[copy];
		},
		wrote: (copy: string) => {
			const now = blob(["hash-object", "--", copy]);
			if (now !== undefined) last[copy] = now;
		},
		save: () => {
			if (record !== undefined) fs.writeFileSync(record, `${JSON.stringify(last, undefined, "\t")}\n`);
		},
	};
}

if (import.meta.main) {
	const template = path.join(import.meta.dirname, "..", "cli", "template");
	if (process.argv.includes("--check")) {
		const stale = staleCopies(template);
		if (stale.length > 0) {
			console.error(
				`These copies of cli/template/shared/ are stale; edit shared/ and run \`node scripts/share.ts\`:\n${stale.map((file) => `  ${file}`).join("\n")}`,
			);
			process.exit(1);
		}
	} else {
		const git = gitEdits(template);
		const { written, kept } = share(template, git);
		git.save();
		for (const file of written) console.log(`Copied shared/ to ${file}`);
		if (kept.length > 0) {
			console.error(
				`These files are copies of cli/template/shared/, edited in the base. Make the edit in shared/ instead (it is copied to every base), then run \`node scripts/share.ts\`:\n${kept.map((file) => `  ${file}`).join("\n")}`,
			);
			process.exit(1);
		}
	}
}
