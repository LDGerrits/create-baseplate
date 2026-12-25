// ESLint for the check. A file that passed is linted again only when it, something it imports or ESLint's setup
// changed (lib/unchanged.ts); a rule that looks further than that runs on every file whenever anything changed.
// A file that only imports something that changed gets the rules that this can matter to.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import {
	ask,
	createLinter,
	type Fixes,
	isCode,
	type Lint,
	looksFurther,
	type Part,
	snapshots,
	socketPath,
	sourcesIn,
} from "../hooks/eslint-server.ts";
import { stateId } from "../lib/fingerprint.ts";
import { gameModel } from "../lib/game.ts";
import { readCheckKnown } from "../lib/rules.ts";
import { fileHash, hashOf, importsOf, installedId, looksAtAll, noteLooked, passesOf } from "../lib/unchanged.ts";
import { released } from "../lib/warm.ts";

const fix = process.argv.includes("--fix");
const root = process.cwd();

const targets = [...new Set(["src", "projects", ...gameModel(root).roots])].filter((dir) => fs.existsSync(dir));
if (targets.length === 0) process.exit(0);

const snapshot = snapshots(root);
const passes = passesOf(root, "lint");

/** The ids each file passes by, from what the files hold now, and which files still have to be linted. */
function plan() {
	const files = sourcesIn(root, targets);
	const imports = importsOf(root);
	const tree = stateId(root, "files");
	if (imports === undefined || tree === undefined)
		return { files, own: files, further: [], same: () => false, pass: () => {} };
	const config = fs.readdirSync(root).filter((name) => /^eslint\.config\.\w+$/.test(name));
	const setupNow = () => hashOf(...[...snapshot()].filter(([file]) => !isCode(file)).flat());
	const setup = setupNow();
	const self = fileHash(root, ".baseplate/tooling/scripts/lint.ts");
	const all = hashOf(setup, self, imports.globals, installedId(root), ...config.map(imports.idOf));
	const own = (file: string) => hashOf("own", all, imports.idOf(file));
	const whole = (file: string) => hashOf("whole", own(file), tree);
	const alone = (file: string) => hashOf("alone", own(file));
	const itself = (file: string) => hashOf("itself", all, file, fileHash(root, file));
	const left = looksAtAll() ? files : files.filter((file) => !passes.has(alone(file)) && !passes.has(whole(file)));
	const further = looksAtAll() ? [] : left.filter((file) => passes.has(own(file)));
	return {
		files,
		own: left.filter((file) => !further.includes(file)),
		further,
		/** Whether the file itself is as it was when it passed, whatever it imports. */
		same: (file: string) => !looksAtAll() && passes.has(itself(file)),
		/** Keeps the pass of these files, but of none that was written since it was read, or imports one that was. */
		pass(passed: string[], withFurther: Set<string>) {
			const changed = imports.changed();
			if (setupNow() !== setup) return;
			const still = passed.filter((file) => !imports.reach(file).some((one) => changed.has(one)));
			passes.add(
				still.flatMap((file) => {
					const text = fs.readFileSync(file, "utf8");
					// Such a comment can turn on any rule.
					if (/\/\*\s*eslint\s/.test(text)) return [whole(file)];
					if (!withFurther.has(file)) return [alone(file), itself(file)];
					// A comment that turns such a rule off can come to do nothing by a change elsewhere.
					if (turnsOffFurther(text)) return [whole(file)];
					return [own(file), whole(file), itself(file)];
				}),
			);
		},
	};
}

function turnsOffFurther(text: string): boolean {
	const comments = [...text.matchAll(/eslint-disable(?:-next-line|-line)?([^\n]*)/g)];
	return comments.some(([, rest = ""]) => {
		const rules = (rest.split(/\s--|\*\//)[0] ?? "").split(",").map((rule) => rule.trim());
		return rules.some((rule) => rule === "" || looksFurther(rule));
	});
}

const serverUp = () =>
	new Promise<boolean>((resolve) => {
		const probe = net.connect(socketPath(root));
		probe.on("connect", () => {
			probe.destroy();
			resolve(true);
		});
		probe.on("error", () => resolve(false));
	});

const waits = process.argv.includes("--wait");
const early = waits ? plan() : undefined;
let served = process.env.BASEPLATE_ESLINT_SERVER !== "0" && (await serverUp());
let here: ReturnType<typeof createLinter> | undefined;
const linter = () => (here ??= createLinter());
// While the check formats, ESLint can load. Any path under src/ loads the whole config; the file needn't exist.
if (early !== undefined && !served && early.own.length + early.further.length > 0) {
	await (await linter()).load("src/index.ts");
}
if (waits) await released();

async function lint(files: string[], fixes: Fixes, part: Part = "all"): Promise<Lint> {
	if (files.length === 0) return { results: [], fixed: [], rewrote: [], further: [] };
	if (served) {
		const reply = await ask(root, files, 120_000, { fixes, part });
		if (reply !== undefined && "results" in reply) return reply;
		served = false;
	}
	return (await linter()).lint(files, fixes, part);
}

const { files, own, further, same, pass } = plan();
noteLooked("lint", own.length, files.length, "files");

// The files with recorded problems stay as they are.
const recorded = new Set(Object.keys(readCheckKnown(root).lint ?? {}));
const how: Fixes = fix ? "check" : "none";
// That a comment for ESLint does nothing any more, only every rule together tells.
const only = new Set(
	own.filter((file) => !recorded.has(file) && same(file) && !/\beslint\b/.test(fs.readFileSync(file, "utf8"))),
);
const lints = [
	await lint(
		own.filter((file) => !recorded.has(file) && !only.has(file)),
		how,
	),
	await lint([...only], how, "imports"),
	await lint(
		own.filter((file) => recorded.has(file)),
		"none",
	),
	await lint(further, how, "further"),
];

const relative = (file: string) => path.relative(root, path.resolve(file)).split(path.sep).join("/");
const results = lints.flatMap((one) => one.results);
const bad = new Set(results.filter(({ messages }) => messages.length > 0).map(({ filePath }) => relative(filePath)));
pass(
	[...own, ...further].filter((file) => !bad.has(file)),
	new Set(lints.flatMap((one) => one.further.map(relative))),
);

const note = process.env.BASEPLATE_FIXED_RULES;
const fixed = [...new Set(lints.flatMap((one) => one.fixed))];
if (note !== undefined && fixed.length > 0) fs.appendFileSync(note, `${fixed.join("\n")}\n`);

const problems = results
	.sort((a, b) => (a.filePath < b.filePath ? -1 : 1))
	.flatMap(({ filePath, messages }) =>
		messages.map(
			({ line, ruleId, message }) =>
				`${path.relative(root, filePath)}:${line}  ${message.replace(/\s*\n\s*/g, " ")}  ${ruleId ?? ""}`,
		),
	);
if (problems.length === 0) process.exit(0);
console.log(`${problems.join("\n")}\n\n✖ ${problems.length} problem${problems.length === 1 ? "" : "s"}`);
process.exit(1);
