// Prints, as Markdown, what changed in the world's .rbxm files between two commits, as rbx-merge's
// text: GitHub shows a binary file as "not shown", so CI writes this to a pull request's job
// summary for reviewers. Prints nothing when no world file changed.
//
// Usage: node .baseplate/tooling/scripts/world-summary.ts <base> <head>
import { execFileSync, spawnSync } from "node:child_process";
import { diffsAsText } from "./rbx-merge.ts";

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

/** What changed in the file between the commits, as a diff of rbx-merge's text, through git's diff driver for models. */
function render(change: Change, base: string, head: string): string {
	if (!diffsAsText(change.file)) {
		return "rbx-merge's diff driver isn't set up in this clone, so git can't show this model as text: `mise run install` sets it up.";
	}
	const diff = spawnSync("git", ["diff", "--no-color", "--no-ext-diff", base, head, "--", change.file], {
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
	});
	if (diff.status !== 0) return `git couldn't show ${change.file} as text: ${diff.stderr.trim()}`;
	return diff.stdout.replace(/^diff --git.*\n((new|deleted) file mode.*\n)?(index.*\n)?/, "");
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
		let out = `## World changes\n\nThe world's models are binary files, so GitHub can't show them. These are the instances and properties that changed.\n\n`;
		for (const change of changes) {
			const next = section(change, render(change, base, head));
			if (out.length + next.length > MAX_BYTES) {
				out += `… and more world files than fit here: run \`git diff\` locally.\n`;
				break;
			}
			out += `${next}\n`;
		}
		process.stdout.write(out);
	}
}
