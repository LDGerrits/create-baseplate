import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ENGINE_SECONDS, runEngine, silent, stoppedEarly } from "../lib/engine.ts";
import { partId, stateId } from "../lib/fingerprint.ts";
import { filesIn, gameProjectOf, gameRoot, gameSettings, languageOf, tsOption } from "../lib/game.ts";
import { foldPackageFrames, scriptsOf, sourceNamer } from "../lib/trace.ts";
import {
	fileHash,
	hashOf,
	importsOf,
	installedId,
	looksAtAll,
	noteLooked,
	onlyImports,
	passesOf,
} from "../lib/unchanged.ts";
import { UNFINISHED } from "../lib/unfinished.ts";

const settings = gameSettings();
const GAME_PROJECT = gameProjectOf(gameRoot(), path.relative(gameRoot(), process.cwd()).replaceAll("\\", "/") || ".");
const typescript = languageOf(gameRoot()) === "typescript";
const STORY = typescript ? "<path>.story.tsx" : "<path>.story.luau";

const shown = (file: string) => path.relative(process.env.ROOT ?? process.cwd(), path.resolve(file));

let named: ((text: string) => string) | undefined;
const withSources = (text: string) => {
	named ??= sourceNamer(scriptsOf(GAME_PROJECT));
	return named(text);
};
// A story's error, with its files named and the packages' frames folded.
const told = (message: string) => foldPackageFrames(withSources(message));

const check = process.argv.includes("--check");
const args = process.argv.slice(2).filter((arg) => arg !== "--check");
// The check draws no pictures, and leaves the ones someone rendered where they are.
const OUT = check ? "build/ui-check" : "build/ui";
if (args.includes("--help") || args.includes("-h")) {
	console.log(`mise run ui                                  render every story and list each picture
mise run ui --filter <text>               only the stories whose file path contains it
${`mise run ui --story ${STORY}`.padEnd(45)}one story; add --controls '{"count":3}' to set its controls,
                                             --actions '[{"type":"click","node":"buy","t":0.2}]' to use it,
                                             --time 0.2 to picture it that soon (1 s by default),
                                             --profile work,alloc to see where its script time goes
mise run ui diff <git ref> --story <path> that story before and after, and diff.png
Any of them takes --viewport <width>x<height> (800x600 by default).`);
	process.exit(0);
}
const viewport = args.some((arg) => arg === "--viewport" || arg.startsWith("--viewport="))
	? []
	: ["--viewport", "800x600"];
const say = check ? () => {} : (line: string) => console.log(line);

// Roblox's own fonts come from an installed Studio, which a cloud session doesn't have. The pictures still show
// layout, size and overlap, so a story missing one is no failure.
const fromStudio = (font: string) => font.startsWith("rbxasset://");
const sayNoText = (fonts: string[]) =>
	console.log(
		`! no text in ${[...new Set(fonts)].join(", ")} is drawn: Roblox's own fonts come from an installed Studio. Judge layout, size and overlap from the pictures.`,
	);

const story = args.indexOf("--story");
if (story !== -1) {
	const name = path.basename(args[story + 1] ?? "story", ".story.tsx").replace(/\.story\.luau$/, "");
	const given = args[story + 1] ?? "";
	const root = process.env.ROOT ?? process.cwd();
	const place = process.env.PLACE ?? "";
	const inProjects = path.relative(path.join(root, "projects"), path.resolve(root, given));
	const multi = settings.multiPlace && !inProjects.startsWith("..");
	if (multi && !["common", place].includes(inProjects.split(path.sep)[0] ?? "")) process.exit(0);
	const tsconfig = multi ? `tsconfig.${place}.json` : "tsconfig.json";
	const compiled = typescript
		? path
				.join(
					root,
					tsOption(root, tsconfig, "outDir", "out"),
					path.relative(path.join(root, tsOption(root, tsconfig, "rootDir", "src")), path.resolve(root, given)),
				)
				.replace(/\.story\.tsx$/, ".story.luau")
		: path.resolve(root, given);
	const rest = args.filter((_, i) => i !== story && i !== story + 1);
	const at = rest.indexOf("diff");
	const diff = at !== -1;
	const ref = diff ? (rest[at + 1] ?? "HEAD") : "";
	const others = diff ? rest.filter((_, i) => i !== at && i !== at + 1) : rest;
	const state = others.join(" ");
	const suffix = state === "" ? "" : `-${createHash("sha1").update(state).digest("hex").slice(0, 8)}`;
	const dir = `build/ui-${diff ? "diff" : "try"}/${name}${suffix}`;
	fs.rmSync(dir, { recursive: true, force: true });
	const command = diff
		? ["diff", "--git-ref", ref, "--story", compiled, "--out", dir, ...others]
		: ["render", "--story", compiled, "--dir", dir, "--time", "1", ...others];
	const run = runEngine("r-interface", [...command, "--rojo", GAME_PROJECT, ...viewport]);
	const ended = stoppedEarly(run, "the story");
	const stopped = ended?.code === UNFINISHED ? silent("the story", ENGINE_SECONDS) : ended;
	if (stopped !== undefined) {
		console.log(`✗ ${stopped.why}`);
		process.exit(stopped.code);
	}
	if (diff) {
		console.log(`${run.stdout}${run.stderr}`.trim());
		console.log(`Pictures: ${shown(dir)}/before, ${shown(dir)}/after, ${shown(dir)}/diff.png`);
		process.exit(run.status ?? 1);
	}
	if (run.status !== 0) {
		console.log(`${run.stdout}${run.stderr}`.trim());
		process.exit(1);
	}
	const scene = JSON.parse(fs.readFileSync(path.join(dir, "scene.json"), "utf8")) as {
		diagnostics: {
			output?: { kind: string; message: string; time: number }[] | Record<string, never>;
			unavailableFonts?: string[] | Record<string, never>;
		};
		nodes?: { class: string; name: string; path: string }[];
	};
	// r-interface writes an empty list as an empty object.
	const { output, unavailableFonts } = scene.diagnostics;
	const lines = Array.isArray(output) ? output : [];
	if (Array.isArray(unavailableFonts)) sayNoText(unavailableFonts);
	for (const line of lines) {
		// r-interface's hint names a tool of its own repo; the node list below says the same here.
		const message = told(
			line.message.replace(/; `node cli\/inspect\.mjs tree <render dir>` lists the node paths$/, ""),
		);
		console.log(`[${line.time.toFixed(2)}s] ${line.kind === "print" ? "" : `${line.kind}: `}${message}`);
	}
	console.log(`Picture: ${shown(path.join(dir, "render.png"))}`);
	const profile = path.join(dir, "profile", "summary.txt");
	if (fs.existsSync(profile)) console.log(`Where its script time went: ${shown(profile)}`);
	const failedAction = lines.some((line) => line.kind === "error" && line.message.includes("--actions"));
	if (failedAction) {
		// A node is named after its React key, or its Name; the story's own frames come first.
		const nodes = (scene.nodes ?? []).filter((node) => !["RInterfaceStory", "StoryTarget"].includes(node.name));
		console.log(`Nodes an action can name: ${nodes.map((node) => `${node.name} (${node.class})`).join(", ")}`);
	}
	process.exit(lines.some((line) => line.kind === "error") ? 1 : 0);
}

const oneStoryOnly = args.filter((arg) => /^--(controls|actions)(=|$)/.test(arg));
if (oneStoryOnly.length > 0) {
	const names = [...new Set(oneStoryOnly.map((arg) => arg.split("=")[0]))];
	console.log(
		`✗ ${names.join(" and ")} set${names.length > 1 ? "" : "s"} up one story: add --story ${STORY} (\`mise run ui -- --help\`).`,
	);
	process.exit(1);
}

// r-interface stops a story still running after this long, and goes on with the others.
const STORY_SECONDS = 60;
const timeout = args.some((arg) => arg === "--timeout" || arg.startsWith("--timeout="))
	? []
	: ["--timeout", `${STORY_SECONDS}`];

/**
 * For the check, the stories that can have changed since they last ran clean, by the path of what each compiles to:
 * not one that runs the same modules, in a game where nothing but other modules changed.
 */
function storiesToRun(): { only?: string[]; pass: (clean: string[]) => void } {
	const root = gameRoot();
	const imports = check && args.length === 0 && path.resolve(root) === process.cwd() ? importsOf(root) : undefined;
	const tree = imports === undefined ? undefined : stateId(root, "files");
	const isModule = (file: string) => /^src\/.*\.tsx?$/.test(file);
	const rest = tree && partId(root, tree, (file) => !isModule(file) && !/^tests\/|\.md$/.test(file));
	if (imports === undefined || rest === undefined || tsOption(root, "tsconfig.json", "rootDir", "src") !== "src")
		return { pass: () => {} };
	const out = tsOption(root, "tsconfig.json", "outDir", "out");
	const compiled = (file: string) =>
		file
			.replace(/^src\//, `${out}/`)
			.replace(/\.tsx?$/, ".luau")
			.replace(/(^|\/)index\.luau$/, "$1init.luau");
	const tools = (process.env.PATH ?? "").split(path.delimiter).filter((folder) => /[\\/]installs[\\/]/.test(folder));
	const all = hashOf(
		rest,
		installedId(root),
		imports.globals,
		...[...new Set(tools)].sort(),
		// What git may ignore.
		...[
			GAME_PROJECT,
			...filesIn(root, ["include", "src"])
				.filter((file) => !isModule(file))
				.sort(),
		].flatMap((file) => [file, fileHash(root, file)]),
	);
	const read = (file: string) => {
		try {
			return fs.readFileSync(path.join(root, file), "utf8");
		} catch {
			return undefined;
		}
	};
	const idOf = (story: string): string | undefined => {
		const modules = imports.reach(story).filter((file) => !file.endsWith(".d.ts"));
		const texts = modules.map((file) => read(compiled(file)));
		if (!texts.every((text) => text !== undefined && onlyImports(text))) return undefined;
		return hashOf(all, imports.idOf(story), ...texts.map((text) => text ?? ""));
	};
	const stories = imports.files.filter((file) => file.endsWith(".story.tsx"));
	const ids = new Map(stories.map((story) => [compiled(story), idOf(story)]));
	const passes = passesOf(root, "ui");
	const only = [...ids].flatMap(([story, id]) => (looksAtAll() || id === undefined || !passes.has(id) ? [story] : []));
	noteLooked("ui", only.length, stories.length, "stories");
	return {
		only,
		pass: (clean) => {
			const changed = imports.changed();
			passes.add(
				stories
					.filter((story) => clean.includes(compiled(story)) && !imports.reach(story).some((file) => changed.has(file)))
					.flatMap((story) => ids.get(compiled(story)) ?? []),
			);
		},
	};
}

const { only, pass } = storiesToRun();
if (only?.length === 0) process.exit(0);
const picked = only === undefined ? [] : ["--filter", only.join("|")];
const filtered = args.some((arg) => arg === "--filter" || arg.startsWith("--filter="));
// r-interface clears the folder of each story it renders.
fs.rmSync(filtered ? path.join(OUT, "report.json") : OUT, { recursive: true, force: true });
// Drawing finds nothing that running a story doesn't, and takes ten seconds without a graphics card.
const pictures = check ? ["--no-png"] : [];
const sweep = spawnSync(
	"r-interface",
	["sweep", "--rojo", GAME_PROJECT, "--out", OUT, ...viewport, ...timeout, ...pictures, ...picked, ...args],
	{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);

interface SweepRecord {
	story: string;
	out: string;
	status: string;
	clean: boolean;
	failure?: string | null;
	missingFonts?: string[];
	warningMessages?: unknown[];
	errors?: unknown[];
}

let report: { records: SweepRecord[] };
try {
	report = JSON.parse(fs.readFileSync(path.join(OUT, "report.json"), "utf8"));
} catch {
	console.log(`r-interface sweep wrote no report (exit ${sweep.status})\n${`${sweep.stdout}${sweep.stderr}`.trim()}`);
	process.exit(1);
}

if (report.records.length === 0) {
	if (filtered && !settings.multiPlace) {
		say("No story matches the filter; `mise run ui` renders them all.");
		process.exit(1);
	}
	say(
		`No stories found. Add a \`${typescript ? "<component>.story.tsx" : "<Component>.story.luau"}\` beside a component (see .agents/skills/build-ui/SKILL.md).`,
	);
	process.exit(0);
}

/** What the story's code raised and warned of, errors first: the picture's scene has the traces the report leaves out. */
function raisedIn(record: SweepRecord): string[] {
	let errors = (record.errors ?? []).map(String);
	let warnings = (record.warningMessages ?? []).map(String);
	try {
		const scene = JSON.parse(fs.readFileSync(path.join(OUT, record.out, "scene.json"), "utf8")) as {
			diagnostics?: { output?: unknown };
		};
		const output = scene.diagnostics?.output;
		if (Array.isArray(output)) {
			const lines = output as { kind: string; message: string }[];
			const of = (kind: string) => lines.filter((line) => line.kind === kind).map((line) => line.message);
			errors = of("error");
			warnings = of("warn");
		}
	} catch {}
	// React warns of an error before it raises it again.
	return [
		...errors,
		...warnings.filter((warning) => !errors.some((error) => error.includes(warning.replace(/^Error: /, "").trim()))),
	];
}

pass(report.records.filter(({ clean }) => clean).map(({ story }) => story.replaceAll("\\", "/")));
let failed = 0;
let unfinished = 0;
for (const record of report.records) {
	const name = record.story
		.replaceAll("\\", "/")
		.replace(typescript ? /^(.*\/)?out\// : /^(.*\/)?src\//, "")
		.replace(/\.story\.luau$/, "");
	const picture = path.join(OUT, record.out, "render.png");
	const missingFonts = check ? [] : (record.missingFonts ?? []).filter((font) => !fromStudio(font));
	if (record.clean && missingFonts.length === 0) {
		say(`✓ ${name}: ${shown(picture)}`);
		continue;
	}
	const stopped = record.status === "timeout" ? silent("it", STORY_SECONDS) : undefined;
	if (stopped?.code === UNFINISHED) {
		unfinished++;
		console.log(`… story ${name}: ${stopped.why}`);
		continue;
	}
	failed++;
	const reason =
		stopped !== undefined
			? stopped.why
			: (record.failure ?? (record.clean ? `no font to draw ${missingFonts.join(", ")}` : undefined));
	const lines = raisedIn(record)
		.flatMap((message) => told(message).split("\n"))
		.filter((line) => line.trim() !== "" && !/^\s*r-interface\.\w+:\d+/.test(line));
	const lead = reason === undefined ? (lines.shift() ?? "not clean") : withSources(reason);
	console.log(`✗ story ${name}: ${lead}`);
	for (const line of lines) if (line !== lead) console.log(`  ${line}`);
	if (fs.existsSync(picture)) console.log(`  picture: ${shown(picture)}`);
}
const undrawn = report.records.flatMap((record) => record.missingFonts ?? []).filter(fromStudio);
if (!check && undrawn.length > 0) sayNoText(undrawn);
if (check && failed > 0) console.log(`Render one story to see it: mise run ui --story ${STORY}`);
if (!check || failed > 0) console.log(`Full report: ${shown(path.join(OUT, "summary.md"))}`);
process.exit(failed > 0 ? 1 : unfinished > 0 ? UNFINISHED : 0);
