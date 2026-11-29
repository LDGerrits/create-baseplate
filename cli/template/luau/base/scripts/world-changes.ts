// The end of `mise run sync`: says what the world's files gained and lost since the last commit, one
// line a file (instances by class for a model, values for a project file), then runs the map check
// on the place Studio just saved, so a part built twice or one that would fall shows up now, not at
// the commit. `git diff` on the files has the details.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { worldDirs } from "./rojo-project.ts";
import { worldPlace } from "./world-place.ts";

const MAX_VALUES = 6;

/** How many instances of each class a model holds, from rbx-merge's text of it. */
export function classCounts(text: string): Map<string, number> {
	const counts = new Map<string, number>();
	for (const line of text.split("\n")) {
		const match = /^\s+([A-Z][A-Za-z0-9]*) "(?:[^"\\]|\\.)*"$/.exec(line);
		if (match?.[1] !== undefined) counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
	}
	return counts;
}

/** "+2 Part, -1 Model" between two models' class counts; "" when they hold the same. */
export function countChange(before: Map<string, number>, after: Map<string, number>): string {
	const classes = [...new Set([...before.keys(), ...after.keys()])].sort();
	return classes
		.map((name) => [name, (after.get(name) ?? 0) - (before.get(name) ?? 0)] as const)
		.filter(([, delta]) => delta !== 0)
		.map(([name, delta]) => `${delta > 0 ? "+" : ""}${delta} ${name}`)
		.join(", ");
}

function flatten(value: unknown, prefix: string, into: Map<string, string>) {
	if (typeof value === "object" && value !== null && !Array.isArray(value) && !isTyped(value)) {
		for (const [key, child] of Object.entries(value)) {
			const name = key === "tree" || key === "$properties" || key === "properties" ? "" : key;
			flatten(child, prefix === "" ? name : name === "" ? prefix : `${prefix}.${name}`, into);
		}
		return;
	}
	into.set(prefix, JSON.stringify(value));
}

const TYPES = new Set(
	"Axes BinaryString Bool BrickColor CFrame Color3 Color3uint8 ColorSequence Content ContentId Enum Faces Float32 Float64 Font Int32 Int64 MaterialColors NumberRange NumberSequence OptionalCFrame PhysicalProperties Ray Rect Ref Region3 SharedString String Tags UDim UDim2 Vector2 Vector3".split(
		" ",
	),
);

/** A Rojo value written with its type, `{"Enum": 0}`, is one value. */
const isTyped = (value: object) => Object.keys(value).length === 1 && TYPES.has(Object.keys(value)[0] ?? "");

/** "ClockTime 14.5 → 17" for each value a project or model JSON file changed. */
export function valueChanges(before: unknown, after: unknown): string[] {
	const a = new Map<string, string>();
	const b = new Map<string, string>();
	flatten(before ?? {}, "", a);
	flatten(after ?? {}, "", b);
	const keys = [...new Set([...a.keys(), ...b.keys()])].filter((key) => a.get(key) !== b.get(key)).sort();
	return keys.map((key) => {
		const name = key === "" ? "(file)" : key;
		if (!a.has(key)) return `${name} = ${b.get(key)}`;
		if (!b.has(key)) return `${name} removed`;
		return `${name} ${a.get(key)} → ${b.get(key)}`;
	});
}

function git(args: string[], cwd: string): { status: number; stdout: Buffer } {
	const run = spawnSync("git", args, { cwd, maxBuffer: 256 * 1024 * 1024 });
	return { status: run.status ?? 1, stdout: run.stdout ?? Buffer.alloc(0) };
}

/** The model as rbx-merge's text, or undefined when rbx-merge can't read it (not installed, say). */
function textOf(bytes: Buffer, name: string): string | undefined {
	fs.mkdirSync(".forge", { recursive: true });
	const file = path.join(fs.mkdtempSync(path.join(".forge", "changes-")), name);
	try {
		fs.writeFileSync(file, bytes);
		const run = spawnSync("rbx-merge", ["textconv", file], {
			encoding: "utf8",
			maxBuffer: 256 * 1024 * 1024,
			shell: process.platform === "win32",
		});
		return run.status === 0 ? run.stdout : undefined;
	} finally {
		fs.rmSync(path.dirname(file), { recursive: true, force: true });
	}
}

/** One line for each world file that differs from the last commit. */
export function changes(dirs: string[] = worldDirs()): string[] {
	const root = git(["rev-parse", "--show-toplevel"], process.cwd()).stdout.toString().trim();
	if (root === "") return [];
	const listed = git(
		["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", ...dirs],
		process.cwd(),
	);
	const entries = listed.stdout
		.toString()
		.split("\0")
		.filter((entry) => entry.length > 3);
	const lines: string[] = [];
	for (const entry of entries) {
		const code = entry.slice(0, 2);
		const file = entry.slice(3);
		const shown = path.relative(process.cwd(), path.join(root, file)) || file;
		const head = git(["show", `HEAD:${file}`], root);
		const before = head.status === 0 ? head.stdout : undefined;
		const onDisk = path.join(root, file);
		const after = fs.existsSync(onDisk) ? fs.readFileSync(onDisk) : undefined;
		const mark = after === undefined ? "-" : before === undefined || code.includes("?") ? "+" : "~";
		if (/\.rbxmx?$/.test(file)) {
			const text = (bytes: Buffer | undefined) => (bytes === undefined ? "" : textOf(bytes, path.basename(file)));
			const [a, b] = [text(before), text(after)];
			if (a === undefined || b === undefined) {
				lines.push(`  ${mark} ${shown}  (rbx-merge can't read it here: run \`mise run install\`)`);
				continue;
			}
			const delta = countChange(classCounts(a), classCounts(b));
			lines.push(`  ${mark} ${shown}  ${delta === "" ? "same instances, properties changed" : delta}`);
		} else if (file.endsWith(".json")) {
			const parse = (bytes: Buffer | undefined) => {
				try {
					return bytes === undefined ? undefined : JSON.parse(bytes.toString());
				} catch {
					return undefined;
				}
			};
			const values = valueChanges(parse(before), parse(after));
			const more = values.length > MAX_VALUES ? `, and ${values.length - MAX_VALUES} more` : "";
			lines.push(`  ${mark} ${shown}  ${values.slice(0, MAX_VALUES).join("; ")}${more}`);
		} else if (!file.endsWith(".gitkeep")) {
			lines.push(`  ${mark} ${shown}`);
		}
	}
	return lines;
}

if (import.meta.main) {
	const lines = changes();
	console.log(
		lines.length === 0
			? "world/ is the same as in the last commit."
			: `World changes since the last commit (\`git diff\` on a file shows each):\n${lines.join("\n")}`,
	);
	const place = worldPlace();
	if (fs.existsSync(place)) {
		const check = spawnSync("lune", ["run", path.join(import.meta.dirname, "check-world"), place], {
			encoding: "utf8",
			maxBuffer: 64 * 1024 * 1024,
		});
		const problems = `${check.stdout ?? ""}`.trim();
		if (check.status === 0) console.log("Map check: no problems.");
		else {
			console.log(
				`Map check: world/ has the edits, but \`mise run check\` fails on these. Fix them in Studio and run \`mise run sync\` again:\n${problems || check.stderr}`,
			);
			process.exitCode = 1;
		}
	}
}
