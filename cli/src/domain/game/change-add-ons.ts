import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Language } from "../add-ons/language.ts";
import { type AddOnChoices, addOnsByLanguage, managedOf, NONE, settleChoices } from "../add-ons/questions.ts";
import { CLASH_SUFFIX, mergeText, readAgentFiles, readBase, writeBase } from "../agent-files/agent-files.ts";
import { type Origin, RECORD_FILE, writeOrigin } from "./origin.ts";
import { renderGame } from "./render.ts";
import type { GameSpec } from "./spec.ts";

export type Tree = Map<string, Buffer>;

export interface ChoiceChangePlan {
	write: Tree;
	remove: string[];
	merged: string[];
	kept: string[];
	skipped: string[];
	clashes: string[];
}

const LOCKFILES = new Set(["pnpm-lock.yaml", "wally.lock", "mise.lock"]);

const isText = (bytes: Buffer) => !bytes.subarray(0, 8000).includes(0);

export function planChoiceChange(
	base: Tree,
	theirs: Tree,
	ours: (file: string) => Buffer | undefined,
	merge: (ours: string, base: string, theirs: string) => string | undefined,
): ChoiceChangePlan {
	const plan: ChoiceChangePlan = {
		write: new Map(),
		remove: [],
		merged: [],
		kept: [],
		skipped: [],
		clashes: [],
	};
	const clash = (file: string, bytes: Buffer) => {
		plan.write.set(file + CLASH_SUFFIX, bytes);
		plan.clashes.push(file);
	};
	for (const file of [...new Set([...base.keys(), ...theirs.keys()])].sort()) {
		const [b, t] = [base.get(file), theirs.get(file)];
		if (b !== undefined && t !== undefined && b.equals(t)) continue;
		const o = ours(file);
		if (t === undefined) {
			if (o === undefined) continue;
			if (b !== undefined && o.equals(b)) plan.remove.push(file);
			else plan.kept.push(file);
			continue;
		}
		if (o === undefined) {
			if (b === undefined) plan.write.set(file, t);
			else plan.skipped.push(file);
			continue;
		}
		if (o.equals(t)) continue;
		if (b === undefined) {
			clash(file, t);
			continue;
		}
		if (o.equals(b)) {
			plan.write.set(file, t);
			continue;
		}
		const merged =
			isText(o) && isText(b) && isText(t)
				? merge(o.toString("utf8"), b.toString("utf8"), t.toString("utf8"))
				: undefined;
		if (merged === undefined) clash(file, t);
		else {
			plan.write.set(file, Buffer.from(merged));
			plan.merged.push(file);
		}
	}
	return plan;
}

function readTree(dir: string): Tree {
	const tree: Tree = new Map();
	const walk = (folder: string) => {
		for (const entry of fs.readdirSync(path.join(dir, folder), { withFileTypes: true })) {
			const relative = folder === "" ? entry.name : `${folder}/${entry.name}`;
			if (entry.isDirectory()) walk(relative);
			else if (entry.isFile() && !LOCKFILES.has(relative) && relative !== RECORD_FILE)
				tree.set(relative, fs.readFileSync(path.join(dir, relative)));
		}
	};
	walk("");
	return tree;
}

export function recordedChoices(
	language: Language,
	addOns: Origin["addOns"],
): { choices: AddOnChoices } | { problem: string } {
	const asked = new Set(addOnsByLanguage[language].map((addOn) => addOn.name));
	// A game made before Rogen was dropped records its `layout`, which is no longer a question.
	const recorded = Object.fromEntries(
		Object.entries(addOns).filter(([name, value]) => name !== "layout" && (asked.has(name) || value !== NONE)),
	);
	return settleChoices(language, { ...recorded, managed: managedOf(recorded) });
}

export interface ChoiceChange extends Omit<ChoiceChangePlan, "write"> {
	written: string[];
	changed: { packages: boolean; wally: boolean; tools: boolean };
}

export function changeAddOns(
	dir: string,
	from: GameSpec,
	to: GameSpec,
	options: {
		keepToolingTests: boolean;
		format?: (dir: string) => void;
	},
): ChoiceChange {
	const temp = fs.mkdtempSync(path.join(os.tmpdir(), "baseplate-add-"));
	try {
		const [baseDir, theirsDir] = [path.join(temp, "base"), path.join(temp, "theirs")];
		for (const [at, spec] of [
			[baseDir, from],
			[theirsDir, to],
		] as const) {
			renderGame(at, spec, options);
			options.format?.(at);
		}
		const read = (file: string) => {
			const at = path.join(dir, file);
			return fs.lstatSync(at, { throwIfNoEntry: false })?.isFile() === true ? fs.readFileSync(at) : undefined;
		};
		const plan = planChoiceChange(readTree(baseDir), readTree(theirsDir), read, mergeText);
		for (const [file, bytes] of plan.write) {
			fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
			fs.writeFileSync(path.join(dir, file), bytes);
		}
		for (const file of plan.remove) {
			fs.rmSync(path.join(dir, file));
			for (let folder = path.dirname(file); folder !== "."; folder = path.dirname(folder)) {
				const at = path.join(dir, folder);
				if (fs.readdirSync(at).length > 0) break;
				fs.rmdirSync(at);
			}
		}
		writeOrigin(dir, to);
		const recorded = readBase(dir);
		if (recorded !== undefined) {
			const [before, after] = [readAgentFiles(baseDir).files, readAgentFiles(theirsDir).files];
			const files = { ...recorded.files };
			for (const file of new Set([...Object.keys(before), ...Object.keys(after)])) {
				if (before[file] === after[file]) continue;
				const text = after[file];
				if (text === undefined) delete files[file];
				else files[file] = text;
			}
			writeBase(dir, { ...recorded, files });
		}
		const touched = new Set([...plan.write.keys(), ...plan.remove]);
		return {
			written: [...plan.write.keys()].filter((file) => !file.endsWith(CLASH_SUFFIX) && !plan.merged.includes(file)),
			remove: plan.remove,
			merged: plan.merged,
			kept: plan.kept,
			skipped: plan.skipped,
			clashes: plan.clashes,
			changed: {
				packages: touched.has("package.json"),
				wally: touched.has("wally.toml"),
				tools: touched.has("mise.toml"),
			},
		};
	} finally {
		fs.rmSync(temp, { recursive: true, force: true });
	}
}
