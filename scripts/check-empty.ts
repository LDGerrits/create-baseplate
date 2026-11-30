// Makes an empty project of each language (or the one named) with the CLI, as a person would, and
// runs its check. The empty project is the language's `empty/` folder plus the kit composed for it
// (kit.json), so a change to the kit, to what base's files say, or to `empty/` shows here: the starter's
// own check never sees a project without the starter.
//
//   node scripts/check-empty.ts [luau|typescript] [--no-build] [--keep]
//
// The projects go in .check-empty/, which git ignores; --keep leaves them to look at.
import fs from "node:fs";
import path from "node:path";
import { languages } from "../cli/src/domain/add-ons/language.ts";
import { EMPTY_FOLDER, EMPTY_RECORD, shorten, withoutGitEnv } from "./repo-check.ts";
import { run } from "./run.ts";
import { stateId, writeRecord } from "./state.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const named = args.find((arg) => !arg.startsWith("--"));
const chosen = languages
	.map((language) => language.value)
	.filter((language) => named === undefined || language === named);
if (chosen.length === 0) {
	console.log(`✗ no language ${named}: ${languages.map((language) => language.value).join(", ")}.`);
	process.exit(1);
}

// A copy of the staged files (the commit hook's) has no packages until they are installed.
if (!fs.existsSync(path.join(ROOT, "node_modules"))) {
	const installed = await run("pnpm", ["install", "--frozen-lockfile", "--silent"], ROOT, { echo: "none" });
	if (installed.code !== 0) {
		console.log(`✗ pnpm install failed:\n${shorten(installed.output)}`);
		process.exit(1);
	}
}

if (!args.includes("--no-build")) {
	const build = await run("pnpm", ["--filter", "create-baseplate", "build"], ROOT, { echo: "none" });
	if (build.code !== 0) {
		console.log(`✗ the CLI didn't build:\n${shorten(build.output)}`);
		process.exit(1);
	}
}

// Without the Claude plugin and Studio's MCP registration, which would touch the person's own settings.
const env = { ...withoutGitEnv(), BASEPLATE_NO_CLAUDE_PLUGIN: "1", BASEPLATE_NO_STUDIO_MCP: "1" };
const folder = path.join(ROOT, EMPTY_FOLDER);
fs.mkdirSync(folder, { recursive: true });

async function checkOne(language: string): Promise<boolean> {
	const started = performance.now();
	const dir = path.join(folder, language);
	fs.rmSync(dir, { recursive: true, force: true });
	const created = await run(
		process.execPath,
		[
			path.join(ROOT, "cli/dist/index.js"),
			dir,
			"--json",
			"--agents",
			"all",
			"--language",
			language,
			"--start",
			"empty",
		],
		ROOT,
		{ env, echo: "none" },
	);
	const seconds = () => ((performance.now() - started) / 1000).toFixed(1);
	let result: { ok?: boolean; error?: string; committed?: boolean; checked?: boolean } = {};
	try {
		result = JSON.parse(created.stdout.slice(created.stdout.lastIndexOf("\n{") + 1));
	} catch {}
	// Inside this repository the project is no repo of its own, so nothing commits it: its check runs here.
	if (created.code !== 0 || result.ok !== true) {
		const why = (result.error ?? created.output).trim();
		console.log(`✗ the empty ${language} project (${seconds()}s): ${dir}\n  ${shorten(why).split("\n").join("\n  ")}`);
		return false;
	}
	await run("git", ["init", "--quiet"], dir, { env, echo: "none" });
	const checked = await run("mise", ["run", "ci"], dir, { env, echo: "none" });
	if (checked.code !== 0) {
		console.log(
			`✗ the empty ${language} project's check (${seconds()}s): ${dir}\n  ${shorten(checked.output).split("\n").join("\n  ")}`,
		);
		return false;
	}
	const last = checked.output.trim().split("\n").at(-1) ?? "";
	console.log(`✓ the empty ${language} project (${seconds()}s): ${last}`);
	if (!args.includes("--keep")) fs.rmSync(dir, { recursive: true, force: true });
	return true;
}

const results = await Promise.all(chosen.map(checkOne));
if (!args.includes("--keep") && fs.readdirSync(folder).length === 0)
	fs.rmSync(folder, { recursive: true, force: true });
if (results.every(Boolean)) {
	if (named === undefined) {
		const id = stateId(ROOT, "files");
		if (id !== undefined) writeRecord(ROOT, EMPTY_RECORD, id);
	}
	process.exit(0);
}
process.exit(1);
