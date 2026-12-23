import fs from "node:fs";
import path from "node:path";
import { editorProblems, luauLspProblems, seleneProblems, sourceProblems, styluaProblems } from "./known.ts";
import { prepare, ROOT, runCheck, type Step, workflowFiles } from "./steps.ts";

const model = await prepare();
const FORMATTED = ["stylua", "format"];
// Offline there is no world of Studio's, and an adopted game may not start without it either.
const boots = !model.adopted && model.managed !== "partial";
const luauFolders = [...model.roots, ...model.tests];
// StyLua skips hidden folders, so the tooling's own Luau (the Lune scripts) is named. An adopted
// project's style isn't the one they are written in.
const formatted = model.adopted ? "." : ". .baseplate/tooling";
const workflows = workflowFiles();
const nothingToPin =
	model.toolManager === undefined &&
	(model.adopted || !fs.existsSync(path.join(ROOT, ".baseplate", "tooling", "kit-tools.json")));

const steps: Step[] = [
	{
		name: "stylua",
		command: `stylua --check ${formatted}`,
		fixCommand: `stylua ${formatted}`,
		perFile: {
			read: styluaProblems,
			command: `stylua --check --output-format=json ${formatted}`,
			format: (files) => `stylua ${files.map((file) => `"${file}"`).join(" ")}`,
		},
		needs: ["generate"],
		format: true,
		off: model.tools.stylua ? undefined : "no stylua.toml",
	},
	{
		name: "format",
		command: "biome ci .",
		fixCommand: "biome check --write --no-errors-on-unmatched .",
		needs: ["generate"],
		format: true,
		off: model.tools.biome ? undefined : "no biome.json",
	},
	{
		name: "sources",
		command: "node .baseplate/tooling/scripts/check-sources.ts",
		needs: FORMATTED,
		perFile: { read: sourceProblems },
	},
	...(nothingToPin
		? []
		: [{ name: "pins", command: "node .baseplate/tooling/scripts/check-pins.ts", needs: ["generate"] }]),
	{
		name: "agent-files",
		command: "node .baseplate/tooling/scripts/agent-files.ts --check",
		needs: FORMATTED,
		off: fs.existsSync(path.join(ROOT, ".baseplate", "agent-files.json")) ? undefined : "no agent files recorded",
	},
	{
		name: "tooling-types",
		command:
			"node .baseplate/tooling/packages/starter/node_modules/typescript/bin/tsc -p .baseplate/tooling/tsconfig.json",
		needs: FORMATTED,
		tooling: true,
		ownTooling: true,
	},
	// Named one by one: with none named, actionlint looks for them through git, and the game may not be a repo.
	{
		name: "workflows",
		command: `actionlint ${workflows}`,
		needs: FORMATTED,
		tooling: true,
		off: workflows === "" ? "no workflows" : undefined,
	},
	{
		name: "tooling-tests",
		command:
			'node --test --test-timeout=120000 --test-force-exit --test-reporter=dot ".baseplate/tooling/hooks/*.test.ts" ".baseplate/tooling/lib/*.test.ts" ".baseplate/tooling/scripts/*.test.ts"',
		needs: FORMATTED,
		tooling: true,
		ownTooling: true,
		ownTests: true,
	},
	{
		name: "analyze",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/analyze.ts"',
		needs: FORMATTED,
		perFile: { read: luauLspProblems },
	},
	{
		name: "analyze-tooling",
		command: "node .baseplate/tooling/scripts/analyze.ts --tooling",
		needs: FORMATTED,
		tooling: true,
		ownTooling: true,
		ownTests: true,
	},
	// Reports after the type-check: an error both show is analyze's to report, and the editor's sourcemap, where its
	// settings ask for another, would change the one analyze reads.
	{
		name: "editor",
		command: "node .baseplate/tooling/scripts/editor.ts --wait",
		needs: ["analyze"],
		warm: FORMATTED,
		perFile: { read: editorProblems },
	},
	{
		name: "editor-tooling",
		command: "node .baseplate/tooling/scripts/editor.ts --tooling",
		needs: ["analyze", "analyze-tooling"],
		tooling: true,
		ownTooling: true,
		ownTests: true,
	},
	{
		name: "selene",
		command: `selene ${luauFolders.join(" ")}`,
		perFile: { read: seleneProblems, command: `selene --display-style=quiet ${luauFolders.join(" ")}` },
		needs: FORMATTED,
		off: !model.tools.selene ? "no selene.toml" : luauFolders.length === 0 ? "no source folders" : undefined,
	},
	{
		name: "place",
		command: `node .baseplate/tooling/scripts/each-place.ts --parallel "mkdir build" "rojo build {game} --output build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-place build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-world build/game.rbxl"${model.managed === "full" ? ' "lune run {root}/.baseplate/tooling/scripts/release-place build/game.rbxl build/release.rbxl"' : ""}`,
		needs: FORMATTED,
	},
	...(boots
		? [
				{
					name: "boot",
					command:
						'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/boot.ts"',
					needs: FORMATTED,
				},
			]
		: []),
	{
		name: "test",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/test.ts"',
		// A game that doesn't start fails its end-to-end tests for the same reason, minutes later if a script loops.
		needs: boots ? [...FORMATTED, "boot"] : FORMATTED,
		off: model.hasSpecs || model.hasE2E ? undefined : "no specs",
	},
	{
		name: "ui",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/ui.ts --check"',
		needs: FORMATTED,
		off: model.hasStories ? undefined : "no stories",
	},
];

await runCheck(model, steps);
