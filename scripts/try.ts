import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkGame, lastJson } from "../.github/scripts/run-games.ts";
import { MAIN_VARIANTS } from "../cli/test/variants.ts";
import {
	applyCorpus,
	corpusFlags,
	examplesMissing,
	intoOwnLayout,
	type Language,
	overlaysOf,
	pathsMisplaced,
} from "./corpus.ts";
import { run } from "./run.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const CLI = path.join(ROOT, "cli/dist/index.js");
const AT_ONCE = 4;

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const keep = args.includes("--keep");
const matrix = args.includes("--matrix");
const corpus = args.includes("--corpus");
const flags = args.filter((arg) => arg !== "--keep" && arg !== "--matrix" && arg !== "--corpus");
if (corpus && (matrix || flags.length > 0)) {
	console.log(
		"✗ --corpus makes one game of each language with no add-ons, and one for each add-on overlay, as CI does; it takes no other flags.",
	);
	process.exit(1);
}
const given = new Set(flags.filter((flag) => flag.startsWith("--")));
const languages: Language[] = ["typescript", "luau"];
const overlays = new Map<string, string>();
const variants = corpus
	? languages.flatMap((language) => [
			corpusFlags(language),
			...overlaysOf(language).map(({ name, flags: extra }) => {
				const variant = [...corpusFlags(language), ...extra];
				overlays.set(variant.join(" "), name);
				return variant;
			}),
		])
	: matrix
		? MAIN_VARIANTS.filter((variant) => !variant.some((flag) => given.has(flag))).map((variant) => [
				...variant,
				...flags,
			])
		: [flags];

const build = await run("turbo", ["run", "build", "--filter=create-baseplate", "--output-logs=errors-only"], ROOT, {
	echo: "none",
});
if (build.code !== 0) {
	console.log(`✗ the CLI didn't build:\n${build.output.trim().split("\n").slice(-20).join("\n")}`);
	process.exit(1);
}

const base = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-try-"));
const env = { ...process.env, BASEPLATE_NO_CLAUDE_PLUGIN: "1", BASEPLATE_TOOLING_TESTS: "1" };

async function tryOne(variant: string[], index: number): Promise<boolean> {
	const dir = path.join(base, `game-${index + 1}`);
	const name = `${corpus ? "the corpus in " : ""}${variant.join(" ") || "the defaults"}`;
	const started = performance.now();
	const seconds = () => ((performance.now() - started) / 1000).toFixed(1);
	const language: Language = variant.includes("typescript") ? "typescript" : "luau";
	let output = "";
	const quietly = async (command: string, args: string[], cwd: string) => {
		const outcome = await run(command, args, cwd, { env, echo: "none" });
		output += outcome.output;
		return outcome;
	};
	const steps = {
		create: async (_flags: string, at: string) => {
			const created = await quietly("node", [CLI, at, "--json", "--agents", "all", ...variant], ROOT);
			const result = lastJson(created.stdout);
			if (result?.error !== undefined) output += `\n${result.error}`;
			return { code: created.code, result };
		},
		mise: async (args: string[], at: string) => (await quietly("mise", args, at)).code,
		hooksPath: async (at: string) => (await quietly("git", ["config", "core.hooksPath"], at)).stdout.trim(),
	};
	const fail = (failure: string, shown = output) => {
		const why = shown.trim().split("\n").slice(-25).join("\n  ");
		console.log(`✗ ${name} (${seconds()}s): ${dir}\n  ${failure}\n  ${why}\n  full output: ${logOf(dir, output)}`);
		return false;
	};

	if (corpus) {
		const created = await steps.create("", dir);
		if (created.code !== 0) return fail(`creating the game failed (exit ${created.code})`);
		const overlay = overlays.get(variant.join(" "));
		applyCorpus(dir, language, overlay);
		const code = await steps.mise(["run", "ci"], dir);
		if (code !== 0) return fail(`mise run ci failed on the corpus (exit ${code})`);
		if (overlay === undefined) {
			intoOwnLayout(dir);
			const moved = await steps.mise(["run", "ci"], dir);
			if (moved !== 0) return fail(`mise run ci failed on the corpus in a layout of its own (exit ${moved})`);
		}
	} else {
		const { failure } = await checkGame("", dir, steps, () => {});
		if (failure !== undefined) return fail(failure.replace(/; the (output|report) is above$/, ""));
		const misplaced = pathsMisplaced(dir);
		if (misplaced.length > 0) return fail("its agent is sent to paths where the file isn't:", misplaced.join("\n"));
		const missing = examplesMissing(dir, language);
		if (missing.length > 0) {
			return fail(
				"code examples an agent reads here are in neither the game's code nor the corpus (cli/corpus):",
				missing.join("\n"),
			);
		}
	}
	console.log(`✓ ${name} (${seconds()}s)${keep ? `: ${dir}` : ""}`);
	if (!keep) fs.rmSync(dir, { recursive: true, force: true });
	return true;
}

// A failed game stays on disk, so its whole output goes beside it; the last lines shown can miss the assertion.
function logOf(dir: string, output: string): string {
	let file = path.join(dir, "try.log");
	try {
		fs.mkdirSync(dir, { recursive: true });
	} catch {
		file = path.join(os.tmpdir(), `try-${path.basename(dir)}.log`);
	}
	fs.writeFileSync(file, output);
	return file;
}

const results: boolean[] = [];
for (let start = 0; start < variants.length; start += AT_ONCE) {
	const batch = variants.slice(start, start + AT_ONCE);
	results.push(...(await Promise.all(batch.map((variant, i) => tryOne(variant, start + i)))));
}
if (fs.readdirSync(base).length === 0) fs.rmSync(base, { recursive: true, force: true });
const failed = results.filter((ok) => !ok).length;
console.log(failed === 0 ? `✓ ${results.length} passed` : `✗ ${failed} of ${results.length} failed`);
process.exit(failed === 0 ? 0 : 1);
