import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { ESLint } from "eslint";
import { ask, fixable, socketPath } from "../hooks/eslint-server.ts";
import { gameModel } from "../lib/game.ts";
import { readCheckKnown } from "../lib/rules.ts";

const fix = process.argv.includes("--fix");
const root = process.cwd();

const noteFixed = (rules: Iterable<string>) => {
	const file = process.env.BASEPLATE_FIXED_RULES;
	const list = [...rules];
	if (file !== undefined && list.length > 0) fs.appendFileSync(file, `${list.join("\n")}\n`);
};
const applied = new Set<string>();
const fixing = (message: { ruleId: string | null }) => {
	const apply = fixable(message.ruleId, true);
	if (apply && message.ruleId !== null) applied.add(message.ruleId);
	return apply;
};

const serverUp = () =>
	new Promise<boolean>((resolve) => {
		const probe = net.connect(socketPath(root));
		probe.on("connect", () => {
			probe.destroy();
			resolve(true);
		});
		probe.on("error", () => resolve(false));
	});

// Fixing leaves the files with recorded problems as they are, which the server can't.
const recorded = new Set(Object.keys(readCheckKnown(root).lint ?? {}));
const viaServer = fix && recorded.size === 0 && process.env.BASEPLATE_ESLINT_SERVER !== "0" && (await serverUp());
const eslint = viaServer
	? undefined
	: new ESLint({
			errorOnUnmatchedPattern: false,
			fix: fix ? fixing : false,
		});
// Any path under src/ loads the whole config; the file needn't exist.
await eslint?.calculateConfigForFile("src/index.ts");

if (process.argv.includes("--wait")) {
	await new Promise<void>((resolve) => {
		process.stdin.once("data", () => resolve());
		process.stdin.once("end", () => process.exit(0));
	});
	process.stdin.destroy();
}

const targets = [...new Set(["src", "projects", ...gameModel(root).roots])].filter((dir) => fs.existsSync(dir));
if (targets.length === 0) process.exit(0);

function report(
	results: { filePath: string; messages: { line: number; ruleId: string | null; message: string }[] }[],
): never {
	const problems = results.flatMap(({ filePath, messages }) =>
		messages.map(
			({ line, ruleId, message }) =>
				`${path.relative(root, filePath)}:${line}  ${message.replace(/\s*\n\s*/g, " ")}  ${ruleId ?? ""}`,
		),
	);
	if (problems.length === 0) process.exit(0);
	console.log(`${problems.join("\n")}\n\n✖ ${problems.length} problem${problems.length === 1 ? "" : "s"}`);
	process.exit(1);
}

if (viaServer) {
	const reply = await ask(root, targets, 120_000, true);
	const results = reply !== undefined && "results" in reply ? reply.results : undefined;
	if (results !== undefined) {
		noteFixed(reply !== undefined && "fixed" in reply ? (reply.fixed ?? []) : []);
		report(results);
	}
}

const linter =
	eslint ??
	new ESLint({
		errorOnUnmatchedPattern: false,
		fix: fix ? fixing : false,
	});
let results = await linter.lintFiles(targets);
const isRecorded = (file: string) => recorded.has(path.relative(root, file).split(path.sep).join("/"));
const untouched = results.filter(({ filePath, output }) => output !== undefined && isRecorded(filePath));
if (fix && untouched.length > 0) {
	const asTheyAre = await new ESLint({ warnIgnored: false }).lintFiles(untouched.map(({ filePath }) => filePath));
	results = [...results.filter((result) => !untouched.includes(result)), ...asTheyAre];
}
if (fix && results.some((result) => result.output !== undefined)) {
	await ESLint.outputFixes(results);
}
noteFixed(applied);
report(results);
