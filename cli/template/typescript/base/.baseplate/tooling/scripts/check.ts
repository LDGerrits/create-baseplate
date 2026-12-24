import fs from "node:fs";
import path from "node:path";
import { hintsFor, ownProblems } from "../hooks/hints.ts";
import { mappedIn } from "../lib/game.ts";
import { staleOutput } from "../lib/stale-output.ts";
import {
	editorProblems,
	lintProblems,
	luauLspProblems,
	seleneProblems,
	sourceProblems,
	styluaProblems,
} from "./known.ts";
import { prepare, ROOT, runCheck, type Step, workflowFiles } from "./steps.ts";

const model = await prepare();
const FORMATTED = ["stylua", "format"];
const workflows = workflowFiles();
// Offline there is no world of Studio's, and an adopted game may not start without it either.
const boots = !model.adopted && model.managed !== "partial";
const nothingToPin =
	model.toolManager === undefined &&
	(model.adopted || !fs.existsSync(path.join(ROOT, ".baseplate", "tooling", "kit-tools.json")));

const steps: Step[] = [
	{
		name: "stylua",
		command: "node .baseplate/tooling/scripts/luau.ts stylua",
		fixCommand: "node .baseplate/tooling/scripts/luau.ts stylua --fix",
		perFile: {
			read: styluaProblems,
			command: "node .baseplate/tooling/scripts/luau.ts stylua --json",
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
	{ name: "compile", command: "mise run --quiet --skip-deps compile", needs: FORMATTED },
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
	// The workflows in .github/workflows: expressions, job and step names, the actions' inputs. Named
	// one by one: with none named, actionlint looks for them through git, and the game may not be a repo.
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
	...(model.places.some((place) => place.dir !== ".")
		? [
				{
					name: "shared-types",
					command: "node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json",
					needs: ["compile"],
				},
			]
		: []),
	{
		name: "luau-lsp",
		command: "node .baseplate/tooling/scripts/luau.ts analyze",
		needs: ["compile"],
		perFile: { read: luauLspProblems },
	},
	{
		name: "luau-lsp-tooling",
		command: "node .baseplate/tooling/scripts/luau.ts analyze --tooling",
		needs: ["compile"],
		tooling: true,
		ownTooling: true,
		ownTests: true,
	},
	// Reports after the type-checks: an error both show is theirs to report, and the editor writes the
	// sourcemap luau-lsp reads.
	{
		name: "editor",
		command: "node .baseplate/tooling/scripts/editor.ts --wait",
		needs: ["compile", "luau-lsp"],
		warm: FORMATTED,
		perFile: { read: editorProblems },
	},
	{
		name: "editor-tooling",
		command: "node .baseplate/tooling/scripts/editor.ts --tooling",
		needs: ["luau-lsp", "luau-lsp-tooling"],
		tooling: true,
		ownTooling: true,
		ownTests: true,
	},
	{
		name: "selene",
		command: "node .baseplate/tooling/scripts/luau.ts selene",
		perFile: { read: seleneProblems, command: "node .baseplate/tooling/scripts/luau.ts selene --quiet" },
		needs: FORMATTED,
		off: model.tools.selene ? undefined : "no selene.toml",
	},
	// Not ESLint's --cache: type-aware rules depend on other files, which it doesn't track and lint.ts does.
	{
		name: "lint",
		command: "node .baseplate/tooling/scripts/lint.ts --wait",
		fixCommand: "node .baseplate/tooling/scripts/lint.ts --wait --fix",
		perFile: { read: lintProblems },
		needs: FORMATTED,
		warm: [],
		off: model.tools.eslint
			? undefined
			: "no eslint.config, so the sides of imports weren't checked; check-place still covers the built place",
	},
	{
		name: "place",
		command: `node .baseplate/tooling/scripts/each-place.ts --parallel "mkdir build" "rojo build {game} --output build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-place build/game.rbxl {place} ${model.places.map((place) => `${model.places.length === 1 ? "*" : place.name}=${mappedIn(place)}`).join(",")}" "lune run {root}/.baseplate/tooling/scripts/check-world build/game.rbxl"${model.managed === "full" ? ' "lune run {root}/.baseplate/tooling/scripts/release-place build/game.rbxl build/release.rbxl"' : ""}`,
		needs: ["compile"],
	},
	...(boots
		? [
				{
					name: "boot",
					command:
						'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/boot.ts"',
					needs: ["compile"],
				},
			]
		: []),
	{
		name: "test",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/test.ts --check"',
		// A game that doesn't start fails its end-to-end tests for the same reason, minutes later if a script loops.
		needs: ["compile", ...(boots ? ["boot"] : [])],
		off: model.hasSpecs || model.hasE2E ? undefined : "no specs",
	},
	{
		name: "ui",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/ui.ts --check"',
		needs: ["compile"],
		off: model.hasStories ? undefined : "no stories",
	},
];

await runCheck(model, steps, {
	hints: (output) => hintsFor(output, mappedIn(model), staleOutput(model)),
	own: ownProblems,
});
