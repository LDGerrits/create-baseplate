import fs from "node:fs";
import path from "node:path";
import { gameModel, sideOfFile } from "../hooks/game.ts";
import { layerErrors, requireEdges, type SourcemapNode } from "./layer-edges.ts";
import { cycleErrors, rootOf, sideOfRoot, structureErrors } from "./layers.ts";
import { readRules, stackRuleOn, underRule, unknownRuleErrors } from "./rules.ts";
import { sideErrors } from "./sides.ts";
import {
	dataStoreErrors,
	duplicateErrors,
	e2eErrors,
	focusedErrors,
	namingErrors,
	silencedErrors,
	specErrors,
	startErrors,
	storyErrors,
} from "./source-rules.ts";
import { unguardedRemotes } from "./unguarded-remotes.ts";

const SKIPPED = new Set([
	"node_modules",
	"Packages",
	"ServerPackages",
	"DevPackages",
	"build",
	"dist",
	".git",
	".luau-lsp",
]);

const model = gameModel();
const sourceRoots = model.roots;
const layerRoots = model.layerRoots;

const errors: string[] = [];
const rules = readRules();
errors.push(...unknownRuleErrors(rules.unknown));

function filesUnder(dir: string): string[] {
	if (!fs.existsSync(dir)) return [];
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const at = path.posix.join(dir, entry.name);
		if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : filesUnder(at);
		return /\.luau?$/.test(entry.name) ? [at] : [];
	});
}

const sources = sourceRoots.flatMap(filesUnder);
const inSources = new Set(sources);

for (const file of sources) {
	if (/\.test\.luau?$/.test(file)) {
		errors.push(
			`${file}: Jest here runs *.spec.luau files only, so this one never runs. Name it ${file.replace(/\.test\.luau?$/, ".spec.luau")}.`,
		);
	}
}
for (const file of filesUnder(".")) {
	if (/\.spec\.luau?$/.test(file) && !inSources.has(file)) {
		errors.push(
			`${file}: a spec outside ${sourceRoots.join(", ")} is in no project file, so it never runs. Move it next to the code it tests.`,
		);
	}
}

const code = (file: string) =>
	fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/--\[(=*)\[[\s\S]*?\]\1\]|--.*$/gm, "") : "";

const ROUTE = /^(server|shared|client)$/;
const SUFFIX = /@(server|client|shared)$/;

/**
 * Where a source file runs, and its instance names below the folder the project file mounts it in. In
 * Rogen's layout, the governing route is the outermost routing folder (`server/`) or `@` suffix
 * (`Bank@server.luau`), and that folder leaves no instance, while the suffix comes off the name. In the
 * Rojo layout the side is the folder under `src/` and the layers are instances.
 */
function routeOf(file: string): { side: string; names: string[] } | undefined {
	if (model.layout === "rojo") {
		const layerRoot = rootOf(file, layerRoots);
		const side = layerRoot === undefined ? undefined : sideOfRoot(layerRoot);
		if (layerRoot === undefined || side === undefined) return undefined;
		return {
			side,
			names: file
				.slice(layerRoot.length + 1)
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

if (!rules.off.has("startByName")) {
	for (const file of sources) {
		const route = routeOf(file);
		if (route !== undefined)
			errors.push(...underRule("startByName", rules.off, startErrors(file, route.side, route.names, code(file))));
	}
}

errors.push(...underRule("layers", rules.off, structureErrors(sources, layerRoots, { lowercase: true })));
if (model.layout === "rojo") {
	errors.push(
		...underRule(
			"layers",
			rules.off,
			sources
				.filter((file) => rootOf(file, layerRoots) === undefined)
				.map(
					(file) =>
						`${file}: ${sourceRoots.join(", ")} holds three folders, server/, client/ and shared/, and nothing else: code goes in the one that runs it.`,
				),
		),
	);
}

// A file's side is the one of the folder the project file mounts it in. Where Rogen writes the project
// file, the folder names' meaning also counts, for a folder the project file doesn't map yet.
for (const file of sources) {
	const side = sideOfFile(model.mounts, file) ?? (model.generator === "rogen" ? routeOf(file)?.side : undefined);
	if (side === "server" || side === "client" || side === "shared") {
		errors.push(...sideErrors(file, side, fs.readFileSync(file, "utf8")));
	}
}

const sourceSet = new Set(sources);
const edgeKeys = new Set<string>();
const edges: [string, string][] = [];
// The layers are checked through the sourcemap, so a game without them doesn't need it.
for (const { dir } of model.starter || !rules.off.has("layers") ? model.places : []) {
	const sourcemap = path.posix.join(dir, "sourcemap.json");
	if (!fs.existsSync(sourcemap)) {
		errors.push(`${sourcemap} is missing, and the layers are checked through it: run \`mise run generate\`.`);
		continue;
	}
	const tree = JSON.parse(fs.readFileSync(sourcemap, "utf8")) as SourcemapNode;
	for (const edge of requireEdges(tree, dir, sourceSet, (file) => fs.readFileSync(file, "utf8"))) {
		if (edgeKeys.has(edge.join(">"))) continue;
		edgeKeys.add(edge.join(">"));
		edges.push(edge);
	}
}
errors.push(...underRule("layers", rules.off, layerErrors(edges, layerRoots)), ...cycleErrors(edges, layerRoots));

if (stackRuleOn("remotes", model)) {
	errors.push(...unguardedRemotes(new Map(sources.map((file) => [file, fs.readFileSync(file, "utf8")]))));
}
const read = (file: string) => fs.readFileSync(file, "utf8");
const multi = fs.existsSync("projects");
const places = model.places.map((place) => place.name);
const testDirs = model.tests.map((dir) => `${dir}/e2e`);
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
	...sources.flatMap((file) => [
		...silencedErrors(file, read(file)),
		...(stackRuleOn("dataStore", model) ? dataStoreErrors(file, read(file)) : []),
		...focusedErrors(file, read(file)),
	]),
	...underRule("specs", rules.off, specErrors(sources, read)),
	...underRule("e2e", rules.off, e2eErrors(sources, e2eTests, read, testFolder)),
	...underRule("stories", rules.off, storyErrors(sources, read)),
	...(fs.existsSync("wally.lock") ? duplicateErrors(read("wally.lock")) : []),
);

for (const error of errors) console.error(error);
if (errors.length > 0) process.exit(1);
