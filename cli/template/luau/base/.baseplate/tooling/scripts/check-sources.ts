import fs from "node:fs";
import path from "node:path";
import { luauCode } from "../lib/code.ts";
import { e2eFolderOf, filesIn, gameModel, sideOfFile } from "../lib/game.ts";
import { readRules, stackRuleOn, underRule, unknownRuleErrors } from "../lib/rules.ts";
import { sideFolderErrors } from "../lib/side-folders.ts";
import { sideErrors } from "../lib/sides.ts";
import {
	dataStoreErrors,
	duplicateErrors,
	e2eErrors,
	focusedErrors,
	namingErrors,
	silencedErrors,
	specErrors,
	storyErrors,
} from "./source-rules.ts";
import { unguardedRemotes } from "./unguarded-remotes.ts";

const model = gameModel();
const sourceRoots = model.roots;

const errors: string[] = [];
const rules = readRules();
errors.push(...unknownRuleErrors(rules.unknown));

const isSource = (file: string) => /\.luau?$/.test(file);
const sources = model.files.filter((file) => isSource(file) && sourceRoots.some((root) => file.startsWith(`${root}/`)));
const inSources = new Set(sources);
const texts = new Map(sources.map((file) => [file, fs.readFileSync(file, "utf8")]));
const read = (file: string) => texts.get(file) ?? (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
const code = (file: string) => luauCode(read(file));

for (const file of sources) {
	if (/\.test\.luau?$/.test(file)) {
		errors.push(
			`${file}: Jest here runs *.spec.luau files only, so this one never runs. Name it ${file.replace(/\.test\.luau?$/, ".spec.luau")}.`,
		);
	}
}
for (const file of filesIn(model.root, ["."])) {
	if (/\.spec\.luau?$/.test(file) && !inSources.has(file)) {
		errors.push(
			`${file}: a spec outside ${sourceRoots.join(", ")} is in no project file, so it never runs. Move it next to the code it tests.`,
		);
	}
}

errors.push(...sideFolderErrors(sources, sourceRoots, model.sideRoots));

for (const file of sources) {
	const side = sideOfFile(model.mounts, file);
	if (side === "server" || side === "client" || side === "shared") {
		errors.push(...sideErrors(file, side, read(file)));
	}
}

if (stackRuleOn("remotes", model)) errors.push(...unguardedRemotes(texts));
const testDirs = model.tests.map((dir) => `${dir}/e2e`);
const e2eTests = testDirs.flatMap((dir) =>
	fs.existsSync(dir) ? fs.readdirSync(dir).map((file) => path.posix.join(dir, file)) : [],
);
const dataStore = stackRuleOn("dataStore", model);
errors.push(
	...underRule("naming", rules.off, namingErrors(sources)),
	...sources.flatMap((file) => [
		...silencedErrors(file, read(file)),
		...(dataStore ? dataStoreErrors(file, read(file)) : []),
		...focusedErrors(file, read(file)),
	]),
	...underRule("specs", rules.off, specErrors(sources, read)),
	...underRule(
		"e2e",
		rules.off,
		e2eErrors(sources, e2eTests, read, (file) => e2eFolderOf(model.places, file)),
	),
	...underRule("stories", rules.off, storyErrors(sources, read)),
	...(fs.existsSync("wally.lock") ? duplicateErrors(read("wally.lock")) : []),
);

for (const error of errors) console.error(error);
if (errors.length > 0) process.exit(1);
