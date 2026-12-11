import fs from "node:fs";
import path from "node:path";
import { e2eFolderOf, filesIn, gameModel, mappedIn } from "../lib/game.ts";
import { readRules, stackRuleOn, underRule, unknownRuleErrors } from "../lib/rules.ts";
import { sideFolderErrors } from "../lib/side-folders.ts";
import { strayTestErrors } from "../lib/test-rules.ts";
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

const model = gameModel();
const sourceRoots = model.roots;
const errors: string[] = [];
const rules = readRules();
errors.push(...unknownRuleErrors(rules.unknown));

const isSource = (file: string) => /\.tsx?$/.test(file) && !file.endsWith(".d.ts");
const sources = model.files.filter((file) => isSource(file) && sourceRoots.some((root) => file.startsWith(`${root}/`)));
const inSources = new Set(sources);
const texts = new Map(sources.map((file) => [file, fs.readFileSync(file, "utf8")]));
const read = (file: string) => texts.get(file) ?? fs.readFileSync(file, "utf8");

for (const file of sources) {
	if (/\.test\.tsx?$/.test(file)) {
		errors.push(
			`${file}: Jest here runs *.spec.ts files only, so this one never runs. Name it ${file.replace(/\.test\.(tsx?)$/, ".spec.$1")}.`,
		);
	}
}
for (const file of filesIn(model.root, ["."])) {
	if (/\.spec\.tsx?$/.test(file) && !inSources.has(file)) {
		errors.push(
			`${file}: a spec outside ${sourceRoots.join(", ")} is never compiled, so it never runs. Move it next to the code it tests.`,
		);
	}
}

for (const file of sources) {
	errors.push(...underRule("startByName", rules.off, startErrors(file, read(file))));
}

errors.push(...sideFolderErrors(sources, sourceRoots, model.sideRoots));

if (stackRuleOn("remotes", model)) errors.push(...unguardedRemotes(texts));
const testDirs = model.tests.map((dir) => `${dir}/e2e`);
const e2eTests = testDirs.flatMap((dir) =>
	fs.existsSync(dir) ? fs.readdirSync(dir).map((file) => path.posix.join(dir, file)) : [],
);
errors.push(
	...underRule("naming", rules.off, namingErrors(sources)),
	...sources.flatMap((file) => disableErrors(file, read(file))),
	...underRule("specs", rules.off, specErrors(sources, read)),
	...underRule(
		"e2e",
		rules.off,
		e2eErrors(sources, e2eTests, read, (file) => e2eFolderOf(model.places, file)),
	),
	...underRule("stories", rules.off, storyErrors(sources, read)),
	...packageErrors(read("package.json"), mountedScopes(model.packages.map((mount) => mount.path)), mappedIn(model)),
	...(fs.existsSync("pnpm-lock.yaml") ? duplicateErrors(read("pnpm-lock.yaml")) : []),
);

// An adopted project may keep other tests in these places.
if (!model.adopted) errors.push(...strayTestErrors(model.files, model.tests));

for (const error of errors) console.error(error);
if (errors.length > 0) process.exit(1);
