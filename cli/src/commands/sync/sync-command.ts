import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isLanguage, type Language } from "../../domain/add-ons/language.ts";
import { settleChoices } from "../../domain/add-ons/questions.ts";
import { type AdoptSpec, adoptionProblem, renderKit } from "../../domain/adopt/adopt.ts";
import { detectProject } from "../../domain/adopt/detect.ts";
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
import { pinVersion, readOrigin } from "../../domain/game/origin.ts";
import { renderGame } from "../../domain/game/render.ts";
import type { GameSpec } from "../../domain/game/spec.ts";
import { withBiomePin } from "../../domain/kit/biome-pin.ts";
import { kitOf } from "../../domain/kit/kit.ts";
import { KIT_TOOLS_FILE, withKitTools } from "../../domain/kit/kit-tools.ts";
import { groupsOf, withGroupPaths } from "../../domain/kit/tooling-paths.ts";

export const SYNC_HELP = `Usage: create-baseplate sync [--check]

Run in a game create-baseplate made or adopted: brings its agent files (AGENTS.md, skills, the
agent tools' settings) up to this version's, keeping the game's own edits, and replaces its tooling
(.baseplate/tooling, which holds Baseplate's tasks) with this version's. A clash is left beside the
file as <file>.baseplate-new to merge by hand.

Options:
  --check  change nothing; exit 1 when the agent files aren't this version's`;

export const isGame = (dir: string) => readOrigin(dir) !== undefined;

type Tooling = ReturnType<typeof readTooling>;

const isPackageFile = (file: string) => file === `${TOOLING_DIR}/pnpm-lock.yaml` || /(^|\/)package\.json$/.test(file);

function templateAgentFiles(spec: GameSpec, keepToolingTests: boolean): AgentFiles & { tooling: Tooling } {
	const kit = kitOf(spec.language);
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-sync-"));
	try {
		const dir = path.join(temp, "game");
		renderGame(dir, spec, { keepToolingTests });
		return { ...readAgentFiles(dir, kit), tooling: readTooling(dir) };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

function ownKit(
	dir: string,
	language: Language,
	spec: AdoptSpec,
	keepToolingTests: boolean,
): AgentFiles & { tooling: Tooling } {
	const temp = renderKit(dir, spec, keepToolingTests);
	try {
		return { ...readAgentFiles(temp, kitOf(language)), tooling: readTooling(temp) };
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}

export function runSync(dir: string, version: string, check: boolean, keepToolingTests: boolean): number {
	const origin = readOrigin(dir);
	if (origin?.name === undefined) {
		console.log("✗ No game here: run create-baseplate sync in a game created by create-baseplate.");
		return 1;
	}
	const { name, language } = origin;
	if (!isLanguage(language)) {
		console.log(`✗ This create-baseplate has no ${language} template: update create-baseplate first.`);
		return 1;
	}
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
		const spec: AdoptSpec = { name, adoption: origin.adopted, agents: origin.agents, version };
		const theirs = ownKit(dir, language, spec, keepToolingTests);
		return applySync(dir, version, language, origin.version, theirs, check, origin.adopted === "agents");
	}
	if (origin.start === "empty") {
		const empty = ownKit(dir, language, { name, adoption: "agents", agents: origin.agents, version }, keepToolingTests);
		return applySync(dir, version, language, origin.version, empty, check);
	}
	const settled = settleChoices(language, origin.addOns);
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
	return applySync(dir, version, language, origin.version, theirs, check);
}

function applySync(
	dir: string,
	version: string,
	language: Language,
	pinned: string | undefined,
	theirs: AgentFiles & { tooling?: Tooling },
	check: boolean,
	record = true,
): number {
	const tooling = theirs.tooling;
	const toolingStale = tooling !== undefined && !sameTooling(readTooling(dir).files, tooling.files);
	const miseFile = path.join(dir, "mise.toml");
	const pathed =
		tooling !== undefined && fs.existsSync(miseFile)
			? withGroupPaths(fs.readFileSync(miseFile, "utf8"), groupsOf(tooling.files))
			: undefined;
	const biome =
		tooling !== undefined && language !== undefined && isLanguage(language) ? withBiomePin(dir, language, pathed) : {};
	const kitToolsText = tooling?.files[KIT_TOOLS_FILE];
	const holdsKitTools =
		kitToolsText !== undefined &&
		language !== undefined &&
		isLanguage(language) &&
		readOrigin(dir)?.adopted === undefined;
	const kitTools = holdsKitTools
		? withKitTools(dir, language, JSON.parse(kitToolsText) as Record<string, string>, {
				mise: biome.mise ?? pathed,
				lock: biome.lock,
			})
		: { moved: [] };
	const base = readBase(dir) ?? { version: pinned ?? "", files: {} };
	const ours = readAgentFiles(dir, kitOf(language), Object.keys(base.files));
	const plan = planSync(base.files, ours.files, theirs.files, mergeText, ours.clashes);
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
		for (const clash of clashes) console.log(`✗ ${clash} isn't merged yet: merge it by hand, then delete it.`);
		return changed ||
			kitTools.mise !== undefined ||
			kitTools.lock !== undefined ||
			toolingStale ||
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
