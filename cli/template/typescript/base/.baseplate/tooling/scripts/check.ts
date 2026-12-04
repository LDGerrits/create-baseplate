import fs from "node:fs";
import path from "node:path";
import { hintsFor } from "../hooks/hints.ts";
import { mappedIn } from "../lib/game.ts";
import { prepare, ROOT, runCheck, type Step, workflowFiles } from "./steps.ts";

const model = prepare();
// StyLua and Biome format different files, so they run side by side, and the other steps wait for both.
const FORMATTED = ["stylua", "format"];
const workflows = workflowFiles();
const steps: Step[] = [
	{
		name: "stylua",
		command: "node .baseplate/tooling/scripts/luau.ts stylua",
		fixCommand: "node .baseplate/tooling/scripts/luau.ts stylua --fix",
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
	// Tests named so they never run, and services nothing starts.
	{ name: "sources", command: "node .baseplate/tooling/scripts/check-sources.ts", needs: FORMATTED },
	// A project that keeps a Rokit, Aftman or Foreman file besides mise.toml: the two must pin alike. And
	// the tools the tooling runs stay at the versions it was built for (kit-tools.json).
	...(model.toolManager === undefined &&
	(model.adopted || !fs.existsSync(path.join(ROOT, ".baseplate", "tooling", "kit-tools.json")))
		? []
		: [{ name: "pins", command: "node .baseplate/tooling/scripts/check-pins.ts", needs: ["generate"] }]),
	// Fails on a file in assets/ that isn't uploaded yet: `mise run assets` uploads it.
	...(model.assets
		? [{ name: "assets", command: "node .baseplate/tooling/scripts/assets.ts --check", needs: FORMATTED }]
		: []),
	{
		name: "agent-files",
		command: "node .baseplate/tooling/scripts/agent-files.ts --check",
		needs: FORMATTED,
		off: fs.existsSync(path.join(ROOT, ".baseplate", "agent-files.json")) ? undefined : "no agent files recorded",
	},
	// The tooling's own TypeScript, by path: a `tsc` earlier on the PATH may be the game's, another version.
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
			'node --test --test-reporter=dot ".baseplate/tooling/hooks/*.test.ts" ".baseplate/tooling/lib/*.test.ts" ".baseplate/tooling/scripts/*.test.ts"',
		needs: FORMATTED,
		tooling: true,
		ownTooling: true,
	},
	// In a multi-place game, the shared code alone, so it can't lean on one place's own code or map.
	...(model.places.some((place) => place.dir !== ".")
		? [
				{
					name: "shared-types",
					command: "node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json",
					needs: ["compile"],
				},
			]
		: []),
	// Rogen checks the compiled Luau too: without out/ it reports every source folder as empty.
	...(model.generator === "rogen"
		? [
				{
					name: "rogen",
					command: 'node .baseplate/tooling/scripts/each-place.ts --parallel "rogen check"',
					needs: ["compile"],
				},
			]
		: []),
	// After compile: the sourcemap holds the compiled TypeScript, which Luau modules may require.
	{ name: "luau-lsp", command: "node .baseplate/tooling/scripts/luau.ts analyze", needs: ["compile"] },
	{
		name: "luau-lsp-tooling",
		command: "node .baseplate/tooling/scripts/luau.ts analyze --tooling",
		needs: ["compile"],
		tooling: true,
		ownTooling: true,
	},
	// What the editor and the agents' plugins show: their language servers, with .vscode/settings.json.
	{ name: "editor", command: "node .baseplate/tooling/scripts/editor.ts", needs: ["luau-lsp"] },
	{
		name: "editor-tooling",
		command: "node .baseplate/tooling/scripts/editor.ts --tooling",
		needs: ["luau-lsp-tooling"],
		tooling: true,
		ownTooling: true,
	},
	{
		name: "selene",
		command: "node .baseplate/tooling/scripts/luau.ts selene",
		needs: FORMATTED,
		off: model.tools.selene ? undefined : "no selene.toml",
	},
	// No --cache: type-aware rules depend on other files, which the cache doesn't track.
	{
		name: "lint",
		command: "node .baseplate/tooling/scripts/lint.ts --wait",
		fixCommand: "node .baseplate/tooling/scripts/lint.ts --wait --fix",
		needs: FORMATTED,
		warm: true,
		off: model.tools.eslint
			? undefined
			: "no eslint.config, so the sides of imports weren't checked; check-place still covers the built place",
	},
	{
		name: "place",
		command: `node .baseplate/tooling/scripts/each-place.ts --parallel "mkdir build" "rojo build {game} --output build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-place build/game.rbxl {place} ${model.places.map((place) => `${model.places.length === 1 ? "*" : place.name}=${mappedIn({ ...model, places: [place], codeProject: place.codeProject })}`).join(",")}" "lune run {root}/.baseplate/tooling/scripts/check-world build/game.rbxl"${model.managed === "full" ? ' "lune run {root}/.baseplate/tooling/scripts/release-place build/game.rbxl build/release.rbxl"' : ""}`,
		needs: ["compile"],
	},
	{
		name: "test",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/test.ts"',
		needs: ["compile"],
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

await runCheck(model, steps, { hints: (output) => hintsFor(output, mappedIn(model)) });
