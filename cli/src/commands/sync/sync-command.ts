import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isLanguage } from "../../domain/add-ons/language.ts";
import { addOnsByLanguage, managedOf, NONE, settleChoices } from "../../domain/add-ons/questions.ts";
import {
	type AdoptSpec,
	adoptionProblem,
	ensureEditorFiles,
	ignoreGenerated,
	miseToml,
	renderKit,
} from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import { hasThinKit, migrateThinMise } from "../../domain/adopt/migrate.ts";
import {
	type AgentFiles,
	applyPlan,
	BASE_FILE,
	CLASH_SUFFIX,
	mergeText,
	planChanges,
	planSync,
	readAgentFiles,
	readBase,
	readTooling,
	sameTooling,
	TOOLING_DIR,
	writeBase,
	writeTooling,
} from "../../domain/agent-files/agent-files.ts";
import type { AgentTool } from "../../domain/agent-files/agent-tools.ts";
import { pinVersion, readOrigin } from "../../domain/game/origin.ts";
import { renderGame } from "../../domain/game/render.ts";
import type { GameSpec } from "../../domain/game/spec.ts";
import { kitOf, modelOf, TASKS_FILE } from "../../domain/kit/kit.ts";
import { addKitPackages } from "../../domain/kit/project-files.ts";
import { migrateMise } from "../../domain/kit/tasks.ts";

export const SYNC_HELP = `Usage: create-baseplate sync [--check]

Run in a game create-baseplate made or adopted: brings its agent files (AGENTS.md, skills, the
agent tools' settings) up to this version's, keeping the game's own edits, and replaces its tooling
(.baseplate/tooling, which holds Baseplate's tasks) with this version's. A clash is left beside the
file as <file>.baseplate-new to merge by hand.

Options:
  --check  change nothing; exit 1 when the agent files aren't this version's`;

/** Whether `dir` is a game create-baseplate made, where `create-baseplate sync` applies. */
export const isGame = (dir: string) => readOrigin(dir) !== undefined;

type Tooling = ReturnType<typeof readTooling>;

function templateAgentFiles(spec: GameSpec, keepToolingTests: boolean): AgentFiles & { tooling: Tooling } {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-sync-"));
	try {
		const dir = path.join(temp, "game");
		renderGame(dir, spec, { keepToolingTests });
		return { ...readAgentFiles(dir), tooling: readTooling(dir) };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

const THIN_KIT_AGENTS: AgentTool[] = ["claude", "codex"];

/** This version's kit for the project in `dir`, composed from the project's own files. */
function ownKit(dir: string, spec: AdoptSpec, keepToolingTests: boolean): AgentFiles & { tooling: Tooling } {
	const temp = renderKit(dir, spec, keepToolingTests);
	try {
		return { ...readAgentFiles(temp), tooling: readTooling(temp) };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

/**
 * A project adopted with the thin kit: the kit's npm packages join package.json and mise.toml is
 * made like a new adoption's, keeping the project's pins. Its old hooks and scripts leave with the
 * agent files merge, since this version's kit doesn't have them.
 */
function migrateThinKit(dir: string, project: NonNullable<ReturnType<typeof detectProject>>, spec: AdoptSpec) {
	const model = modelOf(dir);
	addKitPackages(dir, project.language, kitOf(project.language), model, { setManager: false });
	const miseFile = path.join(dir, "mise.toml");
	const { text, ownSteps } = migrateThinMise(
		fs.readFileSync(miseFile, "utf8"),
		miseToml({ ...project, mise: false }, model, spec.adoption),
	);
	fs.writeFileSync(miseFile, text);
	ensureEditorFiles(dir, project.language);
	ignoreGenerated(dir, project.language);
	const packageFile = path.join(dir, "package.json");
	const pkg = JSON.parse(fs.readFileSync(packageFile, "utf8")) as { baseplate?: Record<string, unknown> };
	pkg.baseplate = { ...pkg.baseplate, agents: spec.agents };
	const indent = /^([ \t]+)"/m.exec(fs.readFileSync(packageFile, "utf8"))?.[1] ?? "\t";
	fs.writeFileSync(packageFile, `${JSON.stringify(pkg, undefined, indent)}\n`);
	console.log("updated mise.toml and package.json for the full kit");
	if (ownSteps.length > 0) {
		console.log(
			`! Steps you added to the check task are in the task project-check now; the kit's check doesn't run them: ${ownSteps.join("; ")}`,
		);
	}
	console.log(
		"Next: mise lock && mise install, then your package manager's install, then mise run check. If steps fail on the project's old code: mise exec -- node .baseplate/tooling/scripts/baseline.ts turns them off, named in package.json.",
	);
}

/**
 * `create-baseplate sync`, run in a game: brings its agent files (AGENTS.md, skills, hooks, the
 * agent tools' settings) up to this version's template, keeping the game's own edits. With
 * `--check` it changes nothing and fails when they're out of date. Returns the exit code.
 */
export function runSync(dir: string, version: string, check: boolean, keepToolingTests: boolean): number {
	const origin = readOrigin(dir);
	if (origin?.name === undefined) {
		console.log("✗ No game here: run create-baseplate sync in a game created by create-baseplate.");
		return 1;
	}
	const { name, language } = origin;
	if (origin.adopted !== undefined) {
		const project = detectProject(dir);
		const problem =
			project === undefined || project.projectFile === undefined
				? "it has no Rojo project file: run create-baseplate adopt to finish adding Baseplate"
				: adoptionProblem({ ...project, mise: false });
		if (project === undefined || problem !== undefined) {
			console.log(`✗ create-baseplate can't sync this project's agent files: ${problem}`);
			return 1;
		}
		const migrating = hasThinKit(dir);
		// The thin kit wrote settings for Claude Code and Codex only, and recorded no agents.
		const spec: AdoptSpec = {
			name,
			adoption: origin.adopted,
			agents: migrating ? THIN_KIT_AGENTS : origin.agents,
			version,
		};
		if (migrating && check) {
			console.log(
				"✗ This project has the agent setup create-baseplate added before the full kit: run create-baseplate sync, which replaces it.",
			);
		}
		if (migrating && !check) migrateThinKit(dir, project, spec);
		const theirs = ownKit(dir, spec, keepToolingTests);
		const code = applySync(dir, version, origin.version, theirs, check, origin.adopted === "agents");
		return migrating && check ? 1 : code;
	}
	// A game from before the tooling moved into .baseplate/tooling still runs it from scripts/, which
	// its mise.toml, configs and commit hook name: replacing the hooks alone would break its check.
	if (fs.existsSync(path.join(dir, "scripts", "check.ts")) && !fs.existsSync(path.join(dir, TOOLING_DIR))) {
		console.log(
			`✗ This game keeps its tooling in scripts/ and .agents/hooks/, from before create-baseplate moved it into ${TOOLING_DIR}: sync can't update it. Create a new game with this version and move the game's code into it.`,
		);
		return 1;
	}
	if (!isLanguage(language)) {
		console.log(`✗ This create-baseplate has no ${language} template: update create-baseplate first.`);
		return 1;
	}
	if (origin.start === "empty") {
		// From the game's own files, so what it added since (a wally.toml, specs) is in what sync writes.
		const empty = ownKit(dir, { name, adoption: "agents", agents: origin.agents, version }, keepToolingTests);
		return applySync(dir, version, origin.version, empty, check);
	}
	const asked = new Set(addOnsByLanguage[language].map((addOn) => addOn.name));
	// A question this version dropped, such as --release, is no matter when the game took none.
	const recorded = Object.fromEntries(
		Object.entries(origin.addOns).filter(([name, value]) => asked.has(name) || value !== NONE),
	);
	// A game made before the managed question had its world in files, whatever the default is now.
	const settled = settleChoices(language, { ...recorded, managed: managedOf(recorded) });
	if ("problem" in settled) {
		console.log(
			`✗ This create-baseplate can't sync the game's add-ons: ${settled.problem} Use the version the game pins.`,
		);
		return 1;
	}
	const theirs = templateAgentFiles(
		{ name, language, start: "starter", choices: settled.choices, agents: origin.agents, version },
		keepToolingTests,
	);
	return applySync(dir, version, origin.version, theirs, check);
}

/** Merges `theirs`, this version's agent files, into the game's three ways; with `check`, only says whether it would change them. */
function applySync(
	dir: string,
	version: string,
	pinned: string | undefined,
	theirs: AgentFiles & { tooling?: Tooling },
	check: boolean,
	record = true,
): number {
	const tooling = theirs.tooling;
	const toolingStale = tooling !== undefined && !sameTooling(readTooling(dir).files, tooling.files);
	// A game made before the kit's tasks moved into the tooling still holds them in its mise.toml.
	const miseFile = path.join(dir, "mise.toml");
	const tasks = tooling?.files[TASKS_FILE];
	const mise =
		tasks !== undefined && fs.existsSync(miseFile) ? migrateMise(fs.readFileSync(miseFile, "utf8"), tasks) : undefined;
	const base = readBase(dir) ?? { version: pinned ?? "", files: {} };
	const ours = readAgentFiles(dir);
	const plan = planSync(base.files, ours.files, theirs.files, mergeText, ours.clashes);
	const changed = planChanges(plan, base.files) || base.version !== version || pinned !== version;
	const clashes = plan.conflicts.map((file) => file + CLASH_SUFFIX);

	if (check) {
		if (changed) console.log(`✗ The agent files aren't create-baseplate ${version}'s yet: run create-baseplate sync.`);
		if (toolingStale) {
			console.log(
				`✗ ${TOOLING_DIR} isn't create-baseplate ${version}'s: run create-baseplate sync, which replaces it.`,
			);
		}
		if (mise !== undefined) {
			console.log(
				`✗ mise.toml still holds Baseplate's tasks, which ${TASKS_FILE} has now: run create-baseplate sync, which moves them.`,
			);
		}
		for (const clash of clashes) console.log(`✗ ${clash} isn't merged yet: merge it by hand, then delete it.`);
		return changed || toolingStale || mise !== undefined || clashes.length > 0 ? 1 : 0;
	}

	applyPlan(dir, plan, theirs.executable);
	if (tooling !== undefined && toolingStale) {
		writeTooling(dir, tooling);
		console.log(`replaced ${TOOLING_DIR}`);
	}
	if (mise !== undefined) {
		fs.writeFileSync(miseFile, mise);
		console.log("updated mise.toml: Baseplate's tasks are in .baseplate/tooling/tasks.toml now");
	}
	if (record) writeBase(dir, { version, files: plan.base });
	if (pinned !== version) pinVersion(dir, version);
	const written = Object.keys(plan.write).filter((file) => !file.endsWith(CLASH_SUFFIX));
	for (const file of written) console.log(`updated ${file}`);
	for (const file of plan.remove.filter((file) => !file.endsWith(CLASH_SUFFIX))) console.log(`removed ${file}`);
	for (const clash of clashes) {
		const file = clash.slice(0, -CLASH_SUFFIX.length);
		console.log(`✗ ${file}: your edits and the template's change touch the same lines.`);
		console.log(`  The template's version is in ${clash}: merge what you want of it into ${file}, then delete it.`);
	}
	console.log(`The agent files are create-baseplate ${version}'s (recorded in ${BASE_FILE}).`);
	return clashes.length > 0 ? 1 : 0;
}
