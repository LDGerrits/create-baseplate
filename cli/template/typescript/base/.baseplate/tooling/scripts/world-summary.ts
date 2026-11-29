// Prints, as Markdown, what changed in the world's .rbxm files between two commits, as rbx-merge's
// text: GitHub shows a binary file as "not shown", so CI writes this to a pull request's job
// summary for reviewers. Prints nothing when no world file changed.
//
// Usage: node .baseplate/tooling/scripts/world-summary.ts <base> <head>
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MAX_LINES_PER_FILE = 300;
const MAX_BYTES = 800_000;

export type Change = { status: "A" | "M" | "D"; file: string };

/** The world's models among `git diff --name-status` lines: world/ in the game, projects/<place>/world/ in a multi-place game, with projects/common/world/, its shared world. */
export function worldChanges(nameStatus: string): Change[] {
	return nameStatus
		.split("\n")
		.map((line) => line.split("\t"))
		.flatMap(([status = "", file = ""]) =>
			/^(projects\/[^/]+\/)?world\/.*\.rbxmx?$/.test(file) && /^[AMD]$/.test(status)
				? [{ status: status as Change["status"], file }]
				: [],
		);
}

export function section(change: Change, text: string): string {
	const label = { A: "added", M: "changed", D: "removed" }[change.status];
	const lines = text.trimEnd().split("\n");
	const shown = lines.slice(0, MAX_LINES_PER_FILE).join("\n");
	const more = lines.length - MAX_LINES_PER_FILE;
	const cut = more > 0 ? `\n… ${more} more lines: run \`git diff\` locally for all of them` : "";
	return `<details><summary><code>${change.file}</code> ${label}</summary>\n\n\`\`\`diff\n${shown}${cut}\n\`\`\`\n\n</details>\n`;
}

/** The file as rbx-merge's text, written to `<into>/<side>/<file>`; an empty file for a side that doesn't have it. */
function text(commit: string | undefined, file: string, into: string, side: "a" | "b"): string {
	const target = path.join(into, side, file);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	if (commit === undefined) {
		fs.writeFileSync(target, "");
		return target;
	}
	const binary = `${target}.rbxm`;
	fs.writeFileSync(binary, execFileSync("git", ["show", `${commit}:${file}`], { maxBuffer: 256 * 1024 * 1024 }));
	const result = spawnSync("rbx-merge", ["textconv", binary], {
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
		shell: process.platform === "win32",
	});
	if (result.status !== 0)
		throw new Error(`rbx-merge textconv failed on ${file}: ${result.stderr || result.error?.message}`);
	fs.writeFileSync(target, result.stdout);
	return target;
}

function render(change: Change, base: string, head: string, into: string): string {
	try {
		text(change.status === "A" ? undefined : base, change.file, into, "a");
		text(change.status === "D" ? undefined : head, change.file, into, "b");
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
	const diff = spawnSync("git", ["diff", "--no-index", "--no-color", "--", `a/${change.file}`, `b/${change.file}`], {
		cwd: into,
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
	});
	return diff.stdout.replace(/^diff --git.*\n(index.*\n)?/, "").replace(/^(---|\+\+\+) ([ab])\/[ab]\//gm, "$1 $2/");
}

if (import.meta.main) {
	const [base, head] = process.argv.slice(2);
	if (base === undefined || head === undefined) {
		console.error("Usage: node .baseplate/tooling/scripts/world-summary.ts <base> <head>");
		process.exit(1);
	}
	const changes = worldChanges(
		execFileSync("git", ["diff", "--name-status", "--no-renames", base, head], { encoding: "utf8" }),
	);
	if (changes.length > 0) {
		const into = fs.mkdtempSync(path.join(os.tmpdir(), "world-summary-"));
		let out = `## World changes\n\nThe world's models are binary files, so GitHub can't show them. These are the instances and properties that changed.\n\n`;
		for (const change of changes) {
			const next = section(change, render(change, base, head, into));
			if (out.length + next.length > MAX_BYTES) {
				out += `… and more world files than fit here: run \`git diff\` locally.\n`;
				break;
			}
			out += `${next}\n`;
		}
		fs.rmSync(into, { recursive: true, force: true });
		process.stdout.write(out);
	}
}
