import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stringifyLike } from "../../base/json-text.ts";
import { isLanguage, type Language } from "../../domain/add-ons/language.ts";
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
import { recordedChoices } from "../../domain/game/change-add-ons.ts";
import { hasOldLayout, migrateLayout } from "../../domain/game/migrate-layout.ts";
import { pinVersion, readOrigin, readRecord, writeRecord } from "../../domain/game/origin.ts";
import { renderGame } from "../../domain/game/render.ts";
import type { GameSpec } from "../../domain/game/spec.ts";
import { toolingImports } from "../../domain/game/tooling-imports.ts";
import { withBiomePin } from "../../domain/kit/biome-pin.ts";
import { makeLink } from "../../domain/kit/compose.ts";
import { baseLinks, kitOf, modelOf, TASKS_FILE } from "../../domain/kit/kit.ts";
import { KIT_TOOLS_FILE, withKitTools, withKitToolsRenovate } from "../../domain/kit/kit-tools.ts";
import { migrateMise } from "../../domain/kit/tasks.ts";
import { groupsOf, withGroupPaths } from "../../domain/kit/tooling-paths.ts";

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

/** The files that say which npm packages the tooling installs: every package.json in it, and its lockfile. */
const isPackageFile = (file: string) => file === `${TOOLING_DIR}/pnpm-lock.yaml` || /(^|\/)package\.json$/.test(file);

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

/**
 * `.claude/skills` as a folder of copies, which an earlier adopt made of the kit's link to .agents/skills, so
 * sync never updated them: the link again, where the copies are the same as .agents/skills. Returns what it
 * did, or why it left them.
 */
function relinkSkills(dir: string, language: Language, check: boolean): { text: string; stale: boolean } | undefined {
	const at = path.join(dir, ".claude", "skills");
	const target = baseLinks(language)[".claude/skills"];
	if (target === undefined || !fs.lstatSync(at, { throwIfNoEntry: false })?.isDirectory()) return undefined;
	const source = path.resolve(path.dirname(at), target);
	const filesOf = (folder: string) =>
		fs.existsSync(folder)
			? fs
					.readdirSync(folder, { recursive: true, encoding: "utf8" })
					.filter((file) => fs.statSync(path.join(folder, file)).isFile())
					.sort()
			: [];
	const mine = filesOf(at);
	const same =
		fs.existsSync(source) &&
		JSON.stringify(mine) === JSON.stringify(filesOf(source)) &&
		mine.every(
			(file) => fs.readFileSync(path.join(at, file), "utf8") === fs.readFileSync(path.join(source, file), "utf8"),
		);
	if (!same) {
		return {
			text: `! .claude/skills is a folder of copies that differ from .agents/skills, so sync leaves it and its skills stay out of date: move what's yours into .agents/skills, delete .claude/skills, and run create-baseplate sync`,
			stale: false,
		};
	}
	if (check)
		return {
			text: "✗ .claude/skills holds copies of .agents/skills, which sync would replace by a link: run create-baseplate sync.",
			stale: true,
		};
	fs.rmSync(at, { recursive: true, force: true });
	makeLink(at, target);
	return {
		text: "replaced .claude/skills, a copy of .agents/skills, by a link to it, so it stays current",
		stale: false,
	};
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
 * A project adopted with the thin kit: mise.toml is made like a new adoption's, keeping the project's
 * pins and everything of its own (what Baseplate wrote is told from what the project added by the exact text). Its old hooks and scripts leave with the
 * agent files merge, since this version's kit doesn't have them. Says what it changed.
 */
function migrateThinKit(dir: string, project: NonNullable<ReturnType<typeof detectProject>>, spec: AdoptSpec) {
	const model = modelOf(dir);
	const miseFile = path.join(dir, "mise.toml");
	const { text, ownSteps, notes } = migrateThinMise(
		fs.readFileSync(miseFile, "utf8"),
		miseToml({ ...project, mise: false }, model, spec.adoption),
		project,
	);
	fs.writeFileSync(miseFile, text);
	const written = ensureEditorFiles(dir, project.language);
	const ignored = ignoreGenerated(dir, project.language);
	// The record may still be package.json's `baseplate` field, which `migrateLayout` moves next; this
	// writes where it is now.
	if (spec.adoption === "agents") {
		const read = readRecord(dir);
		if (read?.legacy === true) {
			const packageFile = path.join(dir, "package.json");
			const original = fs.readFileSync(packageFile, "utf8");
			const pkg = JSON.parse(original) as { baseplate?: Record<string, unknown> };
			pkg.baseplate = { ...pkg.baseplate, agents: spec.agents };
			fs.writeFileSync(packageFile, stringifyLike(pkg, original));
		} else if (read !== undefined) writeRecord(dir, { ...read.record, agents: spec.agents });
	}
	console.log("updated mise.toml for the full kit");
	if (written.length > 0) console.log(`added ${written.join(", ")}`);
	if (ignored.length > 0) console.log(`.gitignore: added ${ignored.join(", ")}`);
	for (const note of notes) console.log(`! mise.toml: ${note}`);
	if (ownSteps.length > 0) {
		console.log(
			`! Steps you added to the check task are in the task project-check now; the kit's check doesn't run them: ${ownSteps.join("; ")}`,
		);
	}
	if (spec.adoption === "tools") {
		const left = [".agents/package.json", ".agents/scripts/check-pins.ts", ".agents/scripts/tool-pins.ts"].filter(
			(file) => fs.existsSync(path.join(dir, file)),
		);
		if (left.length > 0) {
			console.log(
				`! The thin kit's ${left.join(", ")} aren't used any more (the check is in .baseplate/tooling now): delete them once you've looked.`,
			);
		}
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
	let oldLayout = false;
	if (origin !== undefined && isLanguage(origin.language) && hasOldLayout(dir)) {
		if (check) {
			console.log(
				"✗ This game has its record and the kit's packages where create-baseplate kept them before .baseplate/project.json and .baseplate/tooling/package.json (or kept the tooling's packages in one folder): run create-baseplate sync, which moves them.",
			);
			oldLayout = true;
		} else {
			const moved = migrateLayout(dir, origin.language, origin.adopted);
			for (const line of moved.done) console.log(line);
			for (const note of moved.notes) console.log(`! ${note}`);
		}
	}
	const code = syncGame(dir, version, check, keepToolingTests);
	return oldLayout ? 1 : code;
}

function syncGame(dir: string, version: string, check: boolean, keepToolingTests: boolean): number {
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
				`✗ This project has the ${origin.adopted === "agents" ? "agent setup" : "tooling"} create-baseplate added before the full kit: run create-baseplate sync, which replaces it.`,
			);
		}
		if (migrating && !check) migrateThinKit(dir, project, spec);
		const relinked =
			origin.adopted === "agents" && isLanguage(language) ? relinkSkills(dir, language, check) : undefined;
		if (relinked !== undefined) console.log(relinked.text);
		const theirs = ownKit(dir, spec, keepToolingTests);
		const code = applySync(dir, version, origin.version, theirs, check, origin.adopted === "agents");
		return (migrating && check) || relinked?.stale === true ? 1 : code;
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
	const settled = recordedChoices(language, origin.addOns);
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
	// Each group of the tooling's packages the project has puts its binaries on mise.toml's path.
	const pathed =
		tooling !== undefined && fs.existsSync(miseFile)
			? withGroupPaths(mise ?? fs.readFileSync(miseFile, "utf8"), groupsOf(tooling.files))
			: undefined;
	// Biome comes through mise where the project has a biome.json.
	const language = readOrigin(dir)?.language;
	const biome =
		tooling !== undefined && language !== undefined && isLanguage(language)
			? withBiomePin(dir, language, pathed ?? mise)
			: {};
	// The tools the tooling runs, at the versions this version's tooling was built for; a project that existed
	// before Baseplate keeps its own.
	const kitToolsText = tooling?.files[KIT_TOOLS_FILE];
	const holdsKitTools =
		kitToolsText !== undefined &&
		language !== undefined &&
		isLanguage(language) &&
		readOrigin(dir)?.adopted === undefined;
	const kitTools = holdsKitTools
		? withKitTools(dir, language, JSON.parse(kitToolsText) as Record<string, string>, {
				mise: biome.mise ?? pathed ?? mise,
				lock: biome.lock,
			})
		: { moved: [] };
	// The game's configs import some of the tooling's modules, which sync doesn't replace with it.
	const imports = tooling !== undefined ? toolingImports(dir) : {};
	// The game's Renovate leaves them to create-baseplate.
	const renovate = holdsKitTools ? withKitToolsRenovate(dir, language) : undefined;
	const base = readBase(dir) ?? { version: pinned ?? "", files: {} };
	const ours = readAgentFiles(dir);
	const plan = planSync(base.files, ours.files, theirs.files, mergeText, ours.clashes);
	// A project adopted with the tools alone has no agent files, and records none.
	const changed = record
		? planChanges(plan, base.files) || base.version !== version || pinned !== version
		: pinned !== version;
	const clashes = plan.conflicts.map((file) => file + CLASH_SUFFIX);

	if (check) {
		if (changed && record)
			console.log(`✗ The agent files aren't create-baseplate ${version}'s yet: run create-baseplate sync.`);
		else if (changed)
			console.log(
				`✗ .baseplate/project.json pins create-baseplate ${pinned ?? "none"}, not ${version}: run create-baseplate sync.`,
			);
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
		if (pathed !== undefined) {
			console.log(
				"✗ mise.toml's _.path lacks the binaries of the tooling's packages the project has: run create-baseplate sync, which adds them.",
			);
		}
		if (biome.mise !== undefined || biome.lock !== undefined) {
			console.log(
				"✗ The project has a biome.json but mise.toml or mise.lock lacks Biome: run create-baseplate sync, which adds it.",
			);
		}
		for (const moved of kitTools.moved)
			console.log(
				`✗ mise.toml pins ${moved.replace(" → ", ", but this version's tooling runs ")}: run create-baseplate sync.`,
			);
		if (kitTools.moved.length === 0 && kitTools.lock !== undefined)
			console.log("✗ mise.lock doesn't lock the tools the tooling runs at their pins: run create-baseplate sync.");
		if (renovate !== undefined)
			console.log(
				"✗ .github/renovate.json updates the tools the tooling runs, which move with create-baseplate: run create-baseplate sync.",
			);
		for (const file of Object.keys(imports))
			console.log(`✗ ${file} imports the tooling's modules from where they were: run create-baseplate sync.`);
		for (const clash of clashes) console.log(`✗ ${clash} isn't merged yet: merge it by hand, then delete it.`);
		return changed ||
			Object.keys(imports).length > 0 ||
			kitTools.mise !== undefined ||
			kitTools.lock !== undefined ||
			renovate !== undefined ||
			toolingStale ||
			mise !== undefined ||
			pathed !== undefined ||
			biome.mise !== undefined ||
			biome.lock !== undefined ||
			clashes.length > 0
			? 1
			: 0;
	}

	applyPlan(dir, plan, theirs.executable);
	if (tooling !== undefined && toolingStale) {
		const installed = readTooling(dir).files;
		const packagesChanged = [...new Set([...Object.keys(installed), ...Object.keys(tooling.files)])].some(
			(file) => isPackageFile(file) && installed[file] !== tooling.files[file],
		);
		writeTooling(dir, tooling);
		console.log(`replaced ${TOOLING_DIR}`);
		if (packagesChanged) console.log("Its packages changed: run `mise run install` to install them.");
	}
	if (mise !== undefined) {
		fs.writeFileSync(miseFile, mise);
		console.log("updated mise.toml: Baseplate's tasks are in .baseplate/tooling/tasks.toml now");
	}
	if (pathed !== undefined) {
		fs.writeFileSync(miseFile, pathed);
		console.log("updated mise.toml: the binaries of the tooling's packages are on its _.path");
	}
	if (biome.mise !== undefined) {
		fs.writeFileSync(miseFile, biome.mise);
		console.log("updated mise.toml: pinned Biome, which mise installs now");
	}
	if (biome.lock !== undefined) {
		fs.writeFileSync(path.join(dir, "mise.lock"), biome.lock);
		console.log("updated mise.lock: locked Biome");
	}
	if (kitTools.mise !== undefined) fs.writeFileSync(miseFile, kitTools.mise);
	if (kitTools.lock !== undefined) fs.writeFileSync(path.join(dir, "mise.lock"), kitTools.lock);
	for (const moved of kitTools.moved) console.log(`updated mise.toml: ${moved}, the version the tooling runs`);
	for (const [file, text] of Object.entries(imports)) {
		fs.writeFileSync(path.join(dir, file), text);
		console.log(`updated ${file}: imports the tooling's modules from .baseplate/tooling/lib`);
	}
	if (renovate !== undefined) {
		fs.writeFileSync(path.join(dir, ".github", "renovate.json"), renovate);
		console.log(".github/renovate.json: leaves the tools the tooling runs to create-baseplate, which moves them");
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
	console.log(
		record
			? `The agent files are create-baseplate ${version}'s (recorded in ${BASE_FILE}).`
			: `The tooling is create-baseplate ${version}'s.`,
	);
	return clashes.length > 0 ? 1 : 0;
}
