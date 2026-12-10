import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stringifyLike } from "../../base/json-text.ts";
import { templateBase } from "../../base/template.ts";
import type { Language } from "../add-ons/language.ts";
import { taskOverrides } from "../adopt/adopt.ts";
import { ownsBiome } from "../kit/biome-pin.ts";
import { modelOf } from "../kit/kit.ts";
import { RECORD_FILE, readRecord, writeRecord } from "./origin.ts";

export interface Migrated {
	done: string[];
	notes: string[];
}

const NEW_PATH = {
	luau: `_.path = ["{{config_root}}/.baseplate/tooling/node_modules/.bin"]`,
	typescript: `_.path = ["{{config_root}}/node_modules/.bin", "{{config_root}}/.baseplate/tooling/node_modules/.bin"]`,
};
const OLD_PATH = `_.path = ["{{config_root}}/node_modules/.bin"]`;
const OLD_CACHE = `NODE_COMPILE_CACHE = "{{config_root}}/node_modules/.cache/node-compile-cache"`;
const NEW_CACHE = `NODE_COMPILE_CACHE = "{{config_root}}/.baseplate/tooling/node_modules/.cache/node-compile-cache"`;
const NODE_MODULES_LINE = "/.baseplate/tooling/**/node_modules";
const ONE_FOLDER_LINE = "/.baseplate/tooling/node_modules";
const BIOME_SCHEMAS = [
	'"$schema": "./node_modules/@biomejs/biome/configuration_schema.json"',
	'"$schema": "./.baseplate/tooling/node_modules/@biomejs/biome/configuration_schema.json"',
	'"$schema": "./.baseplate/tooling/packages/biome/node_modules/@biomejs/biome/configuration_schema.json"',
];
const BIOME_EDITORS = [
	'"biome.lsp.bin": "${workspaceFolder}/.baseplate/tooling/node_modules/.bin/biome",',
	'"biome.lsp.bin": "${workspaceFolder}/.baseplate/tooling/packages/biome/node_modules/.bin/biome",',
];
const BIOME_RULE = /\t\t\{\n\t\t\t"description": "Biome's tags[\s\S]*?\n\t\t\},\n/;
const BIOME_PATH = '\t"{{config_root}}/.baseplate/tooling/packages/biome/node_modules/.bin",\n';
const BIOME_SCHEMA = '"$schema": "https://biomejs.dev/schemas/latest/schema.json"';
const BIOME_EDITOR = `"biome.lsp.bin": {
\t\t"linux-x64": "\${userHome}/.local/share/mise/shims/biome",
\t\t"darwin-arm64": "\${userHome}/.local/share/mise/shims/biome",
\t\t"win32-x64": "\${env:LOCALAPPDATA}/mise/shims/biome.exe"
\t},`;

const KIT_ONLY = new Set([
	"cross-spawn",
	"@types/cross-spawn",
	"lint-staged",
	"rbx-forge",
	"@ldgerrits/rogen",
	"@isentinel/jest-roblox",
	"typescript-language-server",
]);
const SHARED = new Set(["@biomejs/biome", "@types/node", "typescript"]);
const OURS = new Set(["name", "version", "private", "description", "type", "packageManager", "devDependencies"]);

const readText = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined);
const exact = (version: string) => /^\d/.test(version);

function toolingPins(language: Language): Record<string, string> {
	const folder = path.join(templateBase(language), ".baseplate", "tooling");
	const files = [
		path.join(folder, "package.json"),
		...(fs.existsSync(path.join(folder, "packages")) ? fs.readdirSync(path.join(folder, "packages")) : []).map(
			(group) => path.join(folder, "packages", group, "package.json"),
		),
	];
	return Object.assign(
		{},
		...files.map(
			(file) =>
				(JSON.parse(fs.readFileSync(file, "utf8")) as { devDependencies?: Record<string, string> }).devDependencies,
		),
	) as Record<string, string>;
}

export function hasOldLayout(dir: string): boolean {
	if (readRecord(dir)?.legacy === true) return true;
	const pkg = readText(path.join(dir, "package.json"));
	if (pkg !== undefined) {
		try {
			const dev = (JSON.parse(pkg) as { devDependencies?: Record<string, string> }).devDependencies ?? {};
			if (Object.keys(dev).some((name) => KIT_ONLY.has(name))) return true;
		} catch {}
	}
	if (readText(path.join(dir, "mise.toml"))?.includes(OLD_PATH) === true) return true;
	const ignored = (readText(path.join(dir, ".gitignore")) ?? "")
		.split(/\r?\n/)
		.some((line) => line.trim() === ONE_FOLDER_LINE);
	return ignored || hasNpmBiome(dir);
}

function hasNpmBiome(dir: string): boolean {
	const has = (file: string, texts: string[]) => {
		const text = readText(path.join(dir, file));
		return text !== undefined && texts.some((one) => text.includes(one));
	};
	return (
		fs.existsSync(path.join(dir, ".baseplate", "tooling", "packages", "biome")) ||
		has("mise.toml", [BIOME_PATH]) ||
		(!ownsBiome(dir) && has("biome.json", BIOME_SCHEMAS)) ||
		has(".vscode/settings.json", BIOME_EDITORS)
	);
}

function moveRecord(dir: string, into: Migrated) {
	const read = readRecord(dir);
	if (read?.legacy !== true) return;
	const file = path.join(dir, "package.json");
	const text = fs.readFileSync(file, "utf8");
	const pkg = JSON.parse(text) as Record<string, unknown>;
	const { baseplate: _moved, ...rest } = pkg;
	const { name, ...record } = read.record;
	writeRecord(dir, { ...(name === undefined ? {} : { name }), ...record });
	fs.writeFileSync(file, stringifyLike(rest, text));
	into.done.push(`moved package.json's "baseplate" field to ${RECORD_FILE}`);
}

function removeKitPackages(dir: string, language: Language, adopted: boolean, into: Migrated): boolean {
	const file = path.join(dir, "package.json");
	const text = readText(file);
	if (text === undefined) return false;
	const pkg = JSON.parse(text) as Record<string, unknown> & { devDependencies?: Record<string, string> };
	const pins = toolingPins(language);
	const dev = pkg.devDependencies ?? {};
	const removed: string[] = [];
	const kept: string[] = [];
	for (const [name, version] of Object.entries(dev)) {
		const kit = KIT_ONLY.has(name) || (SHARED.has(name) && !(language === "typescript" && name === "typescript"));
		if (!kit) continue;
		const ours = version === pins[name] || (exact(version) && (KIT_ONLY.has(name) || !adopted));
		if (ours) removed.push(name);
		else kept.push(`${name} ${version}`);
	}
	if (removed.length === 0) {
		if (kept.length > 0) {
			into.notes.push(
				`package.json keeps ${kept.join(", ")}: not at the version the kit pins, so they may be yours. The kit has its own in .baseplate/tooling.`,
			);
		}
		return false;
	}
	for (const name of removed) delete dev[name];
	if (Object.keys(dev).length === 0) delete pkg.devDependencies;
	else pkg.devDependencies = dev;
	const onlyOurs = Object.keys(pkg).every((key) => OURS.has(key));
	if (language === "luau" && onlyOurs) {
		fs.rmSync(file);
		const gone = ["package.json"];
		const lock = path.join(dir, "pnpm-lock.yaml");
		if (fs.existsSync(lock)) fs.rmSync(lock), gone.push("pnpm-lock.yaml");
		const workspace = path.join(dir, "pnpm-workspace.yaml");
		const settings = readText(workspace);
		if (settings !== undefined && isKitWorkspace(settings)) fs.rmSync(workspace), gone.push("pnpm-workspace.yaml");
		else if (settings !== undefined) into.notes.push("pnpm-workspace.yaml has settings beyond the kit's, so it stays.");
		if (fs.existsSync(path.join(dir, "node_modules"))) {
			fs.rmSync(path.join(dir, "node_modules"), { recursive: true, force: true });
			gone.push("node_modules");
		}
		into.done.push(`removed ${gone.join(", ")}: a Luau game's Node packages are the kit's, in .baseplate/tooling now`);
		if (kept.length > 0)
			into.notes.push(`${kept.join(", ")} were in the package.json that went; add them back if they are yours.`);
		return false;
	}
	fs.writeFileSync(file, stringifyLike(pkg, text));
	into.done.push(`package.json: removed ${removed.join(", ")}, which are in .baseplate/tooling now`);
	if (kept.length > 0) {
		into.notes.push(
			`package.json keeps ${kept.join(", ")}: not at the version the kit pins, so they may be yours. The kit has its own in .baseplate/tooling.`,
		);
	}
	return true;
}

function isKitWorkspace(text: string): boolean {
	const known = new Set([
		"minimumReleaseAge: 20160",
		"minimumReleaseAgeExclude:",
		"- rbx-forge",
		'- "@rbx-forge/*"',
		'- "@ldgerrits/rogen"',
	]);
	return text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"))
		.every((line) => known.has(line));
}

function trimWorkspace(dir: string, into: Migrated) {
	const file = path.join(dir, "pnpm-workspace.yaml");
	const text = readText(file);
	if (text === undefined) return;
	const kit = /minimumReleaseAgeExclude:\n {2}- rbx-forge\n {2}- "@rbx-forge\/\*"\n(?: {2}- "@ldgerrits\/rogen"\n)?/;
	if (!kit.test(text)) return;
	fs.writeFileSync(file, text.replace(kit, ""));
	into.done.push("pnpm-workspace.yaml: removed the release-age exclusions for the kit's packages");
}

function removeTsconfigNode(dir: string, language: Language, into: Migrated) {
	const node = path.join(dir, "tsconfig.node.json");
	const text = readText(node);
	if (text === undefined || !text.includes("The project's Node tooling: scripts, agent hooks and config files")) return;
	fs.rmSync(node);
	into.done.push("removed tsconfig.node.json, which .baseplate/tooling/tsconfig.json replaces");
	const tsconfig = path.join(dir, "tsconfig.json");
	const config = readText(tsconfig);
	if (config === undefined) return;
	if (language === "luau") {
		const bare = config.replace(/^\s*\/\/.*$/gm, "").replace(/\s+/g, "");
		if (bare === '{"files":[],"references":[{"path":"./tsconfig.node.json"}]}') {
			fs.rmSync(tsconfig);
			into.done.push("removed tsconfig.json, which only referenced it");
		}
		return;
	}
	const reference =
		/,\n\t\/\/ The Node tooling and config files, so editors type them with tsconfig\.node\.json\.\n\t"references": \[\{ "path": "\.\/tsconfig\.node\.json" \}\]\n/;
	if (reference.test(config)) {
		fs.writeFileSync(tsconfig, config.replace(reference, "\n"));
		into.done.push("tsconfig.json: removed its reference to tsconfig.node.json");
	} else if (config.includes("tsconfig.node.json")) {
		into.notes.push("tsconfig.json still references tsconfig.node.json, which is gone: delete that reference.");
	}
}

function typeOnlyConfigs(dir: string, into: Migrated) {
	const configs = [
		["rbx-forge.config.ts", "rbx-forge", "ForgeConfig"],
		["jest.config.ts", "@isentinel/jest-roblox", "ConfigInput"],
	] as const;
	const places = fs.existsSync(path.join(dir, "projects"))
		? fs.readdirSync(path.join(dir, "projects")).map((place) => path.join("projects", place))
		: [];
	for (const folder of [".", ...places]) {
		for (const [name, pkg, type] of configs) {
			const file = path.join(dir, folder, name);
			const text = readText(file);
			if (text === undefined) continue;
			const old = `import { defineConfig } from "${pkg}";`;
			if (!text.includes(old)) continue;
			const call = "export default defineConfig({";
			const trimmed = text.trimEnd();
			if (!text.includes(call) || !trimmed.endsWith("});")) {
				into.notes.push(
					`${path.posix.join(folder, name)} imports ${pkg}, which is installed in .baseplate/tooling now and can't be imported from here: import its type only (\`import type { ${type} } from "${pkg}"\`) and write the config as \`export default { … } satisfies ${type};\`.`,
				);
				continue;
			}
			const body = text
				.replace(old, `import type { ${type} } from "${pkg}";`)
				.replace(call, "export default {")
				.trimEnd()
				.slice(0, -"});".length);
			fs.writeFileSync(file, `${body}} satisfies ${type};\n`);
			into.done.push(
				`${path.posix.join(folder, name)}: imports the type only, since ${pkg} is in .baseplate/tooling now`,
			);
		}
	}
}

function moveMiseEnv(dir: string, language: Language, into: Migrated) {
	const file = path.join(dir, "mise.toml");
	const text = readText(file);
	if (text === undefined || (!text.includes(OLD_PATH) && !text.includes(OLD_CACHE))) return;
	fs.writeFileSync(file, text.replace(OLD_PATH, NEW_PATH[language]).replace(OLD_CACHE, NEW_CACHE));
	into.done.push("mise.toml: the kit's binaries and compile cache are in .baseplate/tooling now");
}

function ignore(dir: string, into: Migrated, file = ".gitignore") {
	const at = path.join(dir, file);
	const text = readText(at);
	if (text === undefined && file !== ".gitignore") return;
	const lines = (text ?? "").split(/\r?\n/);
	const bare = (line: string) => line.trim().replace(/^\//, "").replace(/\/$/, "");
	if (lines.some((one) => bare(one) === bare(NODE_MODULES_LINE))) return;
	const eol = text?.includes("\r\n") ? "\r\n" : "\n";
	if (lines.some((one) => one.trim() === ONE_FOLDER_LINE)) {
		fs.writeFileSync(at, lines.map((one) => (one.trim() === ONE_FOLDER_LINE ? NODE_MODULES_LINE : one)).join(eol));
		into.done.push(`${file}: ${NODE_MODULES_LINE} takes in the tooling's groups of packages`);
		return;
	}
	if (file !== ".gitignore") return;
	const head = text === undefined || text === "" || text.endsWith("\n") ? "" : eol;
	fs.writeFileSync(at, `${text ?? ""}${head}${NODE_MODULES_LINE}${eol}`);
	into.done.push(`.gitignore: added ${NODE_MODULES_LINE}`);
}

function editBesides(dir: string, into: Migrated) {
	const edits: [string, string, string][] = [
		[
			".github/workflows/renovate-fixups.yml",
			'pin=$(grep -A1 \'"baseplate"\' package.json | sed -n \'s/.*"version": *"\\([^"]*\\)".*/\\1/p\')',
			'pin=$(sed -n \'s/^\\t"version": *"\\([^"]*\\)".*/\\1/p\' .baseplate/project.json)',
		],
		[
			".github/workflows/renovate-fixups.yml",
			'paths: ["**/mise.toml", "**/mise.lock", "package.json"',
			'paths: ["**/mise.toml", "**/mise.lock", ".baseplate/project.json"',
		],
		[
			".github/renovate.json",
			'"managerFilePatterns": ["/^package\\\\.json$/"],\n\t\t\t"matchStrings": ["\\"baseplate\\":\\\\s*\\\\{\\\\s*\\"version\\":\\\\s*\\"(?<currentValue>[^\\"]+)\\""],',
			'"managerFilePatterns": ["/^\\\\.baseplate\\\\/project\\\\.json$/"],\n\t\t\t"matchStrings": ["\\"version\\":\\\\s*\\"(?<currentValue>[^\\"]+)\\""],',
		],
	];
	const edited = new Set<string>();
	for (const [relative, from, to] of edits) {
		const file = path.join(dir, relative);
		const text = readText(file);
		if (text === undefined || !text.includes(from)) continue;
		fs.writeFileSync(file, text.replace(from, to));
		edited.add(relative);
	}
	for (const relative of edited) {
		into.done.push(`${relative}: the record is .baseplate/project.json now`);
	}
	const renovate = path.join(dir, ".github", "renovate.json");
	const config = readText(renovate);
	if (
		config !== undefined &&
		!config.includes('"ignorePaths"') &&
		config.includes('"minimumReleaseAge": "14 days",\n')
	) {
		fs.writeFileSync(
			renovate,
			config.replace(
				'"minimumReleaseAge": "14 days",\n',
				'"minimumReleaseAge": "14 days",\n\t"ignorePaths": ["**/node_modules/**", ".baseplate/**"],\n',
			),
		);
		into.done.push(
			".github/renovate.json: leaves .baseplate/ to create-baseplate sync, which replaces the kit's packages",
		);
	}
}

function moveBiomeToMise(dir: string, language: Language, into: Migrated) {
	const group = path.join(dir, ".baseplate", "tooling", "packages", "biome");
	if (fs.existsSync(group)) {
		if (fs.existsSync(path.join(group, "node_modules"))) {
			into.notes.push(
				"Biome's npm packages are still installed in .baseplate/tooling/node_modules: `mise exec -- pnpm --dir .baseplate/tooling prune` frees them.",
			);
		}
		fs.rmSync(group, { recursive: true, force: true });
		into.done.push(".baseplate/tooling/packages/biome: removed, Biome is a mise tool now");
	}
	const edit = (relative: string, change: (text: string) => string | undefined, said: string) => {
		const file = path.join(dir, relative);
		const text = readText(file);
		const next = text === undefined ? undefined : change(text);
		if (next === undefined || next === text) return;
		fs.writeFileSync(file, next);
		into.done.push(`${relative}: ${said}`);
	};
	edit(
		"mise.toml",
		(text) => text.replace(BIOME_PATH, ""),
		"Biome's folder left the _.path, since mise puts the tool on the path",
	);
	edit(
		"biome.json",
		(text) => {
			const old = ownsBiome(dir) ? undefined : BIOME_SCHEMAS.find((one) => text.includes(one));
			return old === undefined ? undefined : text.replace(old, BIOME_SCHEMA);
		},
		"Biome's schema is online, so it needs nothing installed",
	);
	edit(
		".vscode/settings.json",
		(text) => {
			const old = BIOME_EDITORS.find((one) => text.includes(one));
			if (old !== undefined) return text.replace(old, BIOME_EDITOR);
			const anchor = '\t"editor.formatOnSave": true,\n';
			return text.includes("biomejs.biome") && !text.includes("biome.lsp.bin") && text.includes(anchor)
				? text.replace(anchor, `${anchor}\t${BIOME_EDITOR}\n`)
				: undefined;
		},
		"the editor finds Biome through mise's shim",
	);
	// Renovate reads Biome's version from tags named for the package, which the template's rule says.
	const template = readText(path.join(templateBase(language), ".github", "renovate.json"));
	const rule = template === undefined ? undefined : BIOME_RULE.exec(template)?.[0];
	if (rule !== undefined && fs.existsSync(path.join(dir, "biome.json"))) {
		edit(
			".github/renovate.json",
			(text) =>
				text.includes("biomejs/biome") || !text.includes('"packageRules": [\n')
					? undefined
					: text.replace('"packageRules": [\n', `"packageRules": [\n${rule}`),
			"Renovate updates Biome's pin in mise.toml",
		);
	}
}

function moveOverrides(dir: string, adoption: "agents" | "tools" | undefined, into: Migrated) {
	if (adoption === undefined) return;
	const file = path.join(dir, "mise.toml");
	const text = readText(file);
	if (text === undefined) return;
	const fresh = taskOverrides(modelOf(dir), adoption);
	const tableOf = (name: string, from: string) =>
		new RegExp(`^\\[tasks\\.${name}\\]\\n(?:(?!\\[).*\\n?)*`, "m").exec(from)?.[0];
	const wrote: Record<string, string> = {
		deps: "Make node_modules match the lockfile",
		install: "Install the packages, write the generated files",
	};
	let next = text;
	for (const [name, start] of Object.entries(wrote)) {
		const old = tableOf(name, next);
		if (old === undefined || !old.includes(`description = "${start}`) || old.includes(".baseplate/tooling")) continue;
		const now = tableOf(name, fresh);
		next = now === undefined ? next.replace(old, "").replace(/\n{3,}/g, "\n\n") : next.replace(old, now);
	}
	if (next !== text) {
		fs.writeFileSync(file, next);
		into.done.push(
			"mise.toml: the project's deps and install tasks install the kit's packages in .baseplate/tooling too",
		);
	}
}

function pinPnpm(dir: string, language: Language, into: Migrated) {
	const file = path.join(dir, "mise.toml");
	const text = readText(file);
	if (text === undefined || /^pnpm\s*=/m.test(text)) return;
	const base = readText(path.join(templateBase(language), "mise.toml")) ?? "";
	const pin = /^pnpm = "([^"]+)"/m.exec(base)?.[1];
	if (pin === undefined) return;
	fs.writeFileSync(file, text.replace(/^\[tools\]\n/m, `[tools]\npnpm = "${pin}"\n`));
	into.done.push(`mise.toml: pinned pnpm ${pin}, which installs the kit's packages`);
	into.notes.push("pnpm joined mise.toml's tools: run `mise lock && mise install`.");
}

function refreshLockfile(dir: string, into: Migrated) {
	if (!fs.existsSync(path.join(dir, "pnpm-lock.yaml")) || !fs.existsSync(path.join(dir, "package.json"))) return;
	const run = spawnSync("mise", ["exec", "--", "pnpm", "install", "--lockfile-only", "--silent"], {
		cwd: dir,
		encoding: "utf8",
		shell: process.platform === "win32",
	});
	if (run.status === 0) into.done.push("pnpm-lock.yaml: updated for the packages that left package.json");
	else
		into.notes.push(
			"pnpm-lock.yaml lists packages that left package.json: run `mise exec -- pnpm install --lockfile-only`.",
		);
}

export function migrateLayout(dir: string, language: Language, adoption: "agents" | "tools" | undefined): Migrated {
	const into: Migrated = { done: [], notes: [] };
	moveRecord(dir, into);
	const packageChanged = removeKitPackages(dir, language, adoption !== undefined, into);
	if (language === "typescript") trimWorkspace(dir, into);
	removeTsconfigNode(dir, language, into);
	typeOnlyConfigs(dir, into);
	moveMiseEnv(dir, language, into);
	moveOverrides(dir, adoption, into);
	if (language === "typescript" || adoption !== undefined) pinPnpm(dir, language, into);
	ignore(dir, into);
	ignore(dir, into, ".styluaignore");
	editBesides(dir, into);
	moveBiomeToMise(dir, language, into);
	if (packageChanged) refreshLockfile(dir, into);
	return into;
}
