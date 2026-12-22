import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { clashAdvice, UPGRADE_COMMAND as UPGRADE } from "../../../template/shared/.baseplate/tooling/lib/updates.ts";
import { cliCommand } from "../../base/cli-command.ts";
import { filesUnder, readIfThere } from "../../base/files.ts";
import { isLanguage, type Language } from "../../domain/add-ons/language.ts";
import { settleChoices } from "../../domain/add-ons/questions.ts";
import { type AdoptSpec, adoptionProblem, renderKit } from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
import {
	type AgentFiles,
	applyPlan,
	BASE_FILE,
	CLASH_SUFFIX,
	keepLinks,
	mergeText,
	planChanges,
	planSync,
	readAgentFiles,
	readBase,
	readTooling,
	type Synced,
	sameTooling,
	TOOLING_DIR,
	writeBase,
	writeTooling,
} from "../../domain/agent-files/agent-files.ts";
import { hookApproval } from "../../domain/agent-files/agent-tools.ts";
import { installSteps } from "../../domain/game/install-dependencies.ts";
import { pinVersion, readOrigin } from "../../domain/game/origin.ts";
import { renderGame } from "../../domain/game/render.ts";
import { emptyFiles } from "../../domain/game/scaffold.ts";
import type { GameSpec } from "../../domain/game/spec.ts";
import { kitOf } from "../../domain/kit/kit.ts";
import { targetMise } from "../../domain/kit/mise-sync.ts";
import { movePins, PIN_FILES, readPinFiles, releasePins } from "../../domain/kit/pins.ts";
import { relock } from "../../domain/kit/project-files.ts";

export const SYNC_HELP = `Usage: create-baseplate sync [--check]

Run in a game create-baseplate made or adopted: brings its agent files (AGENTS.md, skills, the
agent tools' settings) up to this version's, keeping the game's own edits, and replaces its tooling
(.baseplate/tooling, which holds Baseplate's tasks) with this version's. Each tool and package version
the game left as Baseplate pinned it (mise.toml, wally.toml, package.json) moves to this version's; one
the game changed stays, but for the tools the tooling runs, such as Rojo, which always move. Where both
changed the same lines, the game's file stays, and <file>.baseplate-new is the merge to finish by hand.

Options:
  --check  change nothing; exit 1 when the agent files aren't this version's`;

type Tooling = ReturnType<typeof readTooling>;

/** This version's agent files and tooling, and the files a game starts with that are its own, such as the starter's. */
type Theirs = AgentFiles & { tooling: Tooling; ownFiles: Set<string> };

const isPackageFile = (file: string) => file === `${TOOLING_DIR}/pnpm-lock.yaml` || /(^|\/)package\.json$/.test(file);

function templateAgentFiles(spec: GameSpec, keepToolingTests: boolean): Theirs {
	const kit = kitOf(spec.language);
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-sync-"));
	try {
		const dir = path.join(temp, "game");
		renderGame(dir, spec, { keepToolingTests });
		const agentFiles = readAgentFiles(dir, kit);
		const ownFiles = new Set(filesUnder(dir).filter((file) => !(file in agentFiles.files)));
		return { ...agentFiles, tooling: readTooling(dir), ownFiles };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

function ownKit(
	dir: string,
	language: Language,
	spec: AdoptSpec,
	keepToolingTests: boolean,
	ownFiles: string[] = [],
): Theirs {
	const temp = renderKit(dir, spec, keepToolingTests);
	try {
		return { ...readAgentFiles(temp, kitOf(language)), tooling: readTooling(temp), ownFiles: new Set(ownFiles) };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

/** An upgrade installs what moved itself; a sync says how. */
export type SyncMode = "check" | "sync" | "upgrade";

export function runSync(dir: string, version: string, mode: SyncMode, keepToolingTests: boolean): Synced {
	const origin = readOrigin(dir);
	if (origin?.name === undefined) {
		console.error("✗ No game here: run sync in the top folder of a game create-baseplate made or adopted.");
		return "failed";
	}
	const { name, language } = origin;
	if (!isLanguage(language)) {
		console.error(`✗ This create-baseplate has no ${language} template: run the latest, \`mise run upgrade\`.`);
		return "failed";
	}
	if (origin.adopted !== undefined) {
		const project = detectProject(dir);
		const problem =
			project === undefined || project.projectFile === undefined
				? `it has no Rojo project file: run ${cliCommand("adopt")} to finish adding Baseplate`
				: adoptionProblem({ ...project, mise: false });
		if (project === undefined || problem !== undefined) {
			console.error(`✗ create-baseplate can't sync this project's agent files: ${problem}`);
			return "failed";
		}
		const spec: AdoptSpec = { name, adoption: origin.adopted, agents: origin.agents, version };
		const theirs = ownKit(dir, language, spec, keepToolingTests);
		return applySync(dir, version, language, origin.version, theirs, mode, origin.adopted === "agents");
	}
	if (origin.start === "empty") {
		const spec: AdoptSpec = { name, adoption: "agents", agents: origin.agents, version };
		const empty = ownKit(dir, language, spec, keepToolingTests, emptyFiles(language));
		return applySync(dir, version, language, origin.version, empty, mode);
	}
	const settled = settleChoices(origin.addOns);
	if ("problem" in settled) {
		console.error(
			`✗ This create-baseplate can't sync the game's add-ons: ${settled.problem} Use the version the game pins.`,
		);
		return "failed";
	}
	const theirs = templateAgentFiles(
		{ name, language, start: "starter", choices: settled.choices, agents: origin.agents, version },
		keepToolingTests,
	);
	return applySync(dir, version, language, origin.version, theirs, mode);
}

function applySync(
	dir: string,
	version: string,
	language: Language,
	pinned: string,
	theirs: Theirs,
	mode: SyncMode,
	record = true,
): Synced {
	const tooling = theirs.tooling;
	const toolingStale = !sameTooling(readTooling(dir).files, tooling.files);
	const ownPins = readOrigin(dir)?.adopted !== undefined;
	const target = targetMise(dir, language, tooling.files, ownPins);
	// A project given only the tools has no agent files to record.
	const base = readBase(dir) ?? { version, files: {} };
	const manifests = { ...readPinFiles(dir), ...(target.mise === undefined ? {} : { "mise.toml": target.mise }) };
	const pins = ownPins ? undefined : movePins(base.pins ?? {}, manifests, releasePins(language));
	const lockFile = path.join(dir, "mise.lock");
	const lock = target.lock ?? readIfThere(lockFile);
	const locked = lock === undefined ? undefined : relock(language, lock, pins?.tools ?? []);
	const ours = readAgentFiles(dir, kitOf(language), Object.keys(base.files));
	const plan = planSync(base.files, ours.files, theirs.files, mergeText, ours.clashes);
	// A file that left the kit for the starter is the game's own now.
	plan.remove = plan.remove.filter((file) => !theirs.ownFiles.has(file));
	plan.kept = plan.kept.filter((file) => !theirs.ownFiles.has(file));
	const changed = record
		? planChanges(plan, base.files) || base.version !== version || pinned !== version
		: pinned !== version;
	const clashes = plan.conflicts.map((file) => file + CLASH_SUFFIX);

	if (mode === "check") {
		const problem = (text: string) => console.error(`✗ ${text}`);
		if (changed && record) problem(`The agent files aren't create-baseplate ${version}'s yet: run \`${UPGRADE}\`.`);
		else if (changed)
			problem(`.baseplate/project.json pins create-baseplate ${pinned}, not ${version}: run \`${UPGRADE}\`.`);
		if (toolingStale)
			problem(`${TOOLING_DIR} isn't create-baseplate ${version}'s: run \`${UPGRADE}\`, which replaces it.`);
		for (const text of target.problems) problem(text);
		for (const moved of pins?.moved ?? []) problem(`${moved} in this version: run \`${UPGRADE}\`.`);
		for (const file of plan.conflicts) {
			problem(
				ours.clashes[file] === undefined
					? `${file}: the game and this version changed the same lines, which \`${UPGRADE}\` leaves to you, in ${file + CLASH_SUFFIX}.`
					: clashAdvice(file, ours.clashes[file] === plan.base[file]),
			);
		}
		const stale = changed || toolingStale || target.problems.length > 0 || (pins?.moved.length ?? 0) > 0;
		return clashes.length > 0 ? "clash" : stale ? "failed" : "done";
	}

	// First, so that an upgrade a file stops halfway doesn't take what it wrote for the game's own edits when run again.
	if (pinned !== version) pinVersion(dir, version);
	applyPlan(dir, plan, theirs.executable);
	const editedCopies = keepLinks(dir, kitOf(language), theirs.links, [base.files, ours.files]);
	const installed = readTooling(dir).files;
	const packagesMoved = [...new Set([...Object.keys(installed), ...Object.keys(tooling.files)])].some(
		(file) => isPackageFile(file) && installed[file] !== tooling.files[file],
	);
	if (toolingStale) {
		writeTooling(dir, tooling);
		console.log(`replaced ${TOOLING_DIR}`);
	}
	for (const file of PIN_FILES) {
		const text = pins?.files[file] ?? (file === "mise.toml" ? target.mise : undefined);
		if (text !== undefined) fs.writeFileSync(path.join(dir, file), text);
	}
	if (locked !== undefined && (target.lock !== undefined || (pins?.tools.length ?? 0) > 0))
		fs.writeFileSync(lockFile, locked);
	for (const change of target.changes) console.log(change);
	for (const moved of pins?.moved ?? []) console.log(`updated ${moved}`);
	for (const kept of pins?.kept ?? []) console.log(`kept ${kept}`);
	if (record) writeBase(dir, { version, files: plan.base, ...(pins === undefined ? {} : { pins: pins.pins }) });
	const written = Object.keys(plan.write).filter((file) => !file.endsWith(CLASH_SUFFIX));
	for (const file of written) console.log(`${file in ours.files ? "updated" : "added"} ${file}`);
	const approval = hookApproval(readOrigin(dir)?.agents ?? []);
	if (approval !== undefined && written.some((file) => /^\.(codex|gemini)\//.test(file))) console.log(approval);
	for (const file of plan.remove.filter((file) => !file.endsWith(CLASH_SUFFIX))) console.log(`removed ${file}`);
	for (const file of plan.kept) {
		console.log(
			`kept ${file}: this version no longer has it, but the game changed it, so it is the game's own now. Delete it if it isn't needed.`,
		);
	}
	for (const file of editedCopies)
		console.log(`kept ${file}: it isn't as Baseplate made it. This version's is in .agents/skills.`);
	for (const file of plan.conflicts) {
		console.error(
			`✗ ${clashAdvice(file, (plan.write[file + CLASH_SUFFIX] ?? ours.clashes[file]) === plan.base[file])}`,
		);
	}
	if (!record) console.log(`The tooling is create-baseplate ${version}'s.`);
	else if (clashes.length === 0)
		console.log(`The agent files are create-baseplate ${version}'s (recorded in ${BASE_FILE}).`);
	else
		console.log(
			`The agent files are create-baseplate ${version}'s (recorded in ${BASE_FILE}) once the ${clashes.length === 1 ? "file" : `${clashes.length} files`} above ${clashes.length === 1 ? "is" : "are"} merged.`,
		);
	if (mode === "sync" && (packagesMoved || target.changes.length > 0 || (pins?.moved.length ?? 0) > 0)) {
		const steps = installSteps(dir).map((args) => `\`mise ${args.join(" ")}\``);
		console.log(`To install what moved, run ${steps.join(", then ")}.`);
	}
	return clashes.length > 0 ? "clash" : "done";
}
