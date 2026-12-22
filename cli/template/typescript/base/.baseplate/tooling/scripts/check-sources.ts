import fs from "node:fs";
import { filesIn, gameModel, mappedIn } from "../lib/game.ts";
import { stackRuleOn } from "../lib/rules.ts";
import { mountsByFeature, namesakeErrors, sideFolderErrors } from "../lib/side-folders.ts";
import { strayTestErrors } from "../lib/test-rules.ts";
import { disableErrors, duplicateErrors, mountedScopes, packageErrors, startErrors } from "./source-rules.ts";
import { unguardedRemotes } from "./unguarded-remotes.ts";

const model = gameModel();
const sourceRoots = model.roots;
const errors: string[] = [];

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

// The starter's entry scripts start services and controllers by file name, so one named otherwise never starts.
if (model.starter) for (const file of sources) errors.push(...startErrors(file, read(file)));

const byFeature = mountsByFeature(
	model.mounts.map((mount) => mount.path),
	model.sideRoots,
);
errors.push(...sideFolderErrors(sources, sourceRoots, model.sideRoots, byFeature), ...namesakeErrors(sources));

if (stackRuleOn("remotes", model)) errors.push(...unguardedRemotes(texts));
errors.push(
	...sources.flatMap((file) => disableErrors(file, read(file))),
	...packageErrors(read("package.json"), mountedScopes(model.packages.map((mount) => mount.path)), mappedIn(model)),
	...(fs.existsSync("pnpm-lock.yaml") ? duplicateErrors(read("pnpm-lock.yaml")) : []),
);

// An adopted project may keep other tests in these places.
if (!model.adopted) errors.push(...strayTestErrors(model.files, model.tests));

for (const error of errors) console.error(error);
if (errors.length > 0) process.exit(1);
