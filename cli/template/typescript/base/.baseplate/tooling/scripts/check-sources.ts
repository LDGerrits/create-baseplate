import fs from "node:fs";
import path from "node:path";
import { cycleErrors, importEdges, structureErrors } from "./layers.ts";
import { readRules, underRule, unknownRuleErrors } from "./rules.ts";
import {
	disableErrors,
	duplicateErrors,
	e2eErrors,
	mountedScopes,
	namingErrors,
	packageErrors,
	specErrors,
	startErrors,
	storyErrors,
} from "./source-rules.ts";
import { unguardedRemotes } from "./unguarded-remotes.ts";

const SKIPPED = new Set(["node_modules", "out", "include", "build", "dist", ".git"]);

const multi = fs.existsSync("projects");
const places = multi
	? fs.readdirSync("projects").filter((place) => place !== "common" && fs.existsSync(`projects/${place}/src`))
	: [""];
const sourceRoots = multi ? ["projects/common/src", ...places.map((place) => `projects/${place}/src`)] : ["src"];

const errors: string[] = [];
const rules = readRules();
errors.push(...unknownRuleErrors(rules.unknown));

function filesUnder(dir: string): string[] {
	if (!fs.existsSync(dir)) return [];
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const at = path.posix.join(dir, entry.name);
		if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : filesUnder(at);
		return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [at] : [];
	});
}

const sources = sourceRoots.flatMap(filesUnder);
const inSources = new Set(sources);

for (const file of sources) {
	if (/\.test\.tsx?$/.test(file)) {
		errors.push(
			`${file}: Jest here runs *.spec.ts files only, so this one never runs. Name it ${file.replace(/\.test\.(tsx?)$/, ".spec.$1")}.`,
		);
	}
}
for (const file of filesUnder(".")) {
	if (/\.spec\.tsx?$/.test(file) && !inSources.has(file)) {
		errors.push(
			`${file}: a spec outside ${sourceRoots.join(", ")} is never compiled, so it never runs. Move it next to the code it tests.`,
		);
	}
}

for (const file of sources) {
	errors.push(...underRule("startByName", rules.off, startErrors(file, fs.readFileSync(file, "utf8"))));
}

errors.push(...underRule("layers", rules.off, structureErrors(sources, sourceRoots)));
errors.push(
	...cycleErrors(
		importEdges(new Map(sources.map((file) => [file, fs.readFileSync(file, "utf8")])), path.posix.join),
		sourceRoots,
	),
);

errors.push(...unguardedRemotes(new Map(sources.map((file) => [file, fs.readFileSync(file, "utf8")]))));
const read = (file: string) => fs.readFileSync(file, "utf8");
const testDirs = multi ? places.map((place) => `projects/${place}/tests/e2e`) : ["tests/e2e"];
const testFolder = (file: string) => {
	if (!multi) return "tests/e2e";
	const place = file.split("/")[1] ?? "";
	return `projects/${place === "common" ? (places.includes("game") ? "game" : places[0]) : place}/tests/e2e`;
};
const e2eTests = testDirs.flatMap((dir) =>
	fs.existsSync(dir) ? fs.readdirSync(dir).map((file) => path.posix.join(dir, file)) : [],
);
errors.push(
	...underRule("naming", rules.off, namingErrors(sources)),
	...sources.flatMap((file) => disableErrors(file, read(file))),
	...underRule("specs", rules.off, specErrors(sources, read)),
	...underRule("e2e", rules.off, e2eErrors(sources, e2eTests, read, testFolder)),
	...underRule("stories", rules.off, storyErrors(sources, read)),
	...packageErrors(
		read("package.json"),
		mountedScopes(
			[".", ...places.map((place) => `projects/${place}`)].flatMap((dir) =>
				fs.existsSync(dir)
					? fs
							.readdirSync(dir)
							.filter((file) => file.endsWith(".rogen.json"))
							.map((file) => read(path.posix.join(dir, file)))
					: [],
			),
		),
	),
	...(fs.existsSync("pnpm-lock.yaml") ? duplicateErrors(read("pnpm-lock.yaml")) : []),
);

for (const error of errors) console.error(error);
if (errors.length > 0) process.exit(1);
