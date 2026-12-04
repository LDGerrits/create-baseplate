import fs from "node:fs";
import path from "node:path";
import { luauCode } from "../lib/code.ts";
import { e2eFolderOf, filesIn, gameModel, sideOfFile } from "../lib/game.ts";
import { readRules, stackRuleOn, underRule, unknownRuleErrors } from "../lib/rules.ts";
import { rootOf, sideFolderErrors, sideOfRoot } from "../lib/side-folders.ts";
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
// Each source, read once.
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

const ROUTE = /^(server|shared|client)$/;
const SUFFIX = /@(server|client|shared)$/;

/**
 * Where a source file runs, and its instance names below the folder the project file mounts it in. In
 * Rogen's layout, the governing route is the outermost routing folder (`server/`) or `@` suffix
 * (`Bank@server.luau`), and that folder leaves no instance, while the suffix comes off the name. In the
 * Rojo layout the side is the folder under `src/`.
 */
function routeOf(file: string): { side: string; names: string[] } | undefined {
	if (model.layout === "rojo") {
		const sideRoot = rootOf(file, model.sideRoots);
		const side = sideRoot === undefined ? undefined : sideOfRoot(sideRoot);
		if (sideRoot === undefined || side === undefined) return undefined;
		return {
			side,
			names: file
				.slice(sideRoot.length + 1)
				.replace(/\.luau?$/, "")
				.split("/"),
		};
	}
	const root = sourceRoots.find((dir) => file.startsWith(`${dir}/`)) ?? "";
	const parts = file
		.slice(root.length + 1)
		.replace(/\.luau?$/, "")
		.split("/");
	let side: string | undefined;
	const names: string[] = [];
	for (const part of parts) {
		const folder = side === undefined ? ROUTE.exec(part)?.[0] : undefined;
		if (folder !== undefined) {
			side = folder;
			continue;
		}
		const suffix = SUFFIX.exec(part)?.[1];
		if (side === undefined && suffix !== undefined) side = suffix;
		names.push(part.replace(SUFFIX, ""));
	}
	return side === undefined ? undefined : { side, names };
}

if (model.layout === "rojo") errors.push(...sideFolderErrors(sources, sourceRoots, model.sideRoots));

// A file's side is the one of the folder the project file mounts it in. Where Rogen writes the project
// file, the folder names' meaning also counts, for a folder the project file doesn't map yet.
for (const file of sources) {
	const side = sideOfFile(model.mounts, file) ?? (model.generator === "rogen" ? routeOf(file)?.side : undefined);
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
