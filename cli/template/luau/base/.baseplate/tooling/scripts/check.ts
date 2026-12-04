import fs from "node:fs";
import path from "node:path";
import { prepare, ROOT, runCheck, type Step, workflowFiles } from "./steps.ts";

const model = prepare();
const FORMATTED = ["stylua", "format"];
const luauFolders = [...model.roots, ...model.tests];
const workflows = workflowFiles();
const steps: Step[] = [
	// StyLua skips hidden folders, so the tooling's own Luau (the Lune scripts) is named.
	{
		name: "stylua",
		command: "stylua --check . .baseplate/tooling",
		fixCommand: "stylua . .baseplate/tooling",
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
	// Tests named so they never run, services nothing starts, and remotes taken without Remo.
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
	...(model.generator === "rogen" ? [{ name: "rogen", command: "rogen check", needs: FORMATTED }] : []),
	{
		name: "analyze",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/analyze.ts"',
		needs: FORMATTED,
	},
	{
		name: "analyze-tooling",
		command: "node .baseplate/tooling/scripts/analyze.ts --tooling",
		needs: FORMATTED,
		tooling: true,
		ownTooling: true,
	},
	// What the editor and the agents' plugins show: their language servers, with .vscode/settings.json.
	{ name: "editor", command: "node .baseplate/tooling/scripts/editor.ts", needs: ["analyze"] },
	{
		name: "editor-tooling",
		command: "node .baseplate/tooling/scripts/editor.ts --tooling",
		needs: ["analyze-tooling"],
		tooling: true,
		ownTooling: true,
	},
	// The folders the project file mounts, and tests/, which a multi-place game keeps in each place.
	{
		name: "selene",
		command: `selene ${luauFolders.join(" ")}`,
		needs: FORMATTED,
		off: !model.tools.selene ? "no selene.toml" : luauFolders.length === 0 ? "no source folders" : undefined,
	},
	{
		name: "place",
		command: `node .baseplate/tooling/scripts/each-place.ts --parallel "mkdir build" "rojo build {game} --output build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-place build/game.rbxl" "lune run {root}/.baseplate/tooling/scripts/check-world build/game.rbxl"${model.managed === "full" ? ' "lune run {root}/.baseplate/tooling/scripts/release-place build/game.rbxl build/release.rbxl"' : ""}`,
		needs: FORMATTED,
	},
	{
		name: "test",
		command:
			'node .baseplate/tooling/scripts/each-place.ts --parallel "node {root}/.baseplate/tooling/scripts/test.ts"',
		needs: FORMATTED,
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
