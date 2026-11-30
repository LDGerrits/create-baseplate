import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { languages } from "../src/domain/add-ons/language.ts";
import { emptyProblem } from "../src/domain/game/start.ts";
import { composeAgents, conditionsIn, generatedAgents, parseCondition } from "../src/domain/kit/agents.ts";
import { fieldOf, type Model, modelOf } from "../src/domain/kit/kit.ts";
import { CLI, create, GIT_IDENTITY, recordOf, saveRecord, tempDir } from "./helpers.ts";

const TEMPLATE = path.resolve(import.meta.dirname, "../template");
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const pkgOf = (dir: string) => JSON.parse(read(dir, "package.json")) as Record<string, any>;

/** Every file under `dir`, as a path relative to it, without .git, node_modules and the offline docs' folder walked into. */
function walk(dir: string, at = ""): string[] {
	return fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap((entry) => {
		const file = at === "" ? entry.name : `${at}/${entry.name}`;
		if (entry.name === ".git" || entry.name === "node_modules" || entry.isSymbolicLink()) return [];
		return entry.isDirectory() ? walk(dir, file) : [file];
	});
}

/** The files of `dir` a pattern names, where `*` stands for part of one name. */
function filesMatching(dir: string, pattern: string): string[] {
	const regex = new RegExp(`^${pattern.replace(/[.]/g, "\\.").replace(/\*/g, "[^/]*")}$`);
	return walk(dir).filter((file) => regex.test(file));
}

/** The words of the starter, which an empty project's agent docs must not mention. */
const STARTER_WORDS =
	/features\/|app\/|game\/|platform\/|Rogen|startByName|Vide|Flamework|Remo\b|ProfileStore|Lapis|Charm|Reflex|Jecs|Janitor|add-feature|write-tests|build-ui/;

for (const { value: language } of languages) {
	const made = (...flags: string[]) => {
		const cwd = tempDir();
		const run = create(cwd, "game", "--language", language, "--start", "empty", ...flags);
		assert.equal(run.status, 0, run.stderr + run.stdout);
		return { dir: path.join(cwd, "game"), result: JSON.parse(run.stdout.trim().split("\n").at(-1) ?? "{}") };
	};

	test(`${language}: an empty project is a Rojo project with the kit, and nothing of the starter`, () => {
		const { dir, result } = made();
		assert.equal(result.start, "empty");
		assert.deepEqual(result.addOns, {});
		const project = JSON.parse(read(dir, "default.project.json"));
		assert.equal(project.name, "game");
		assert.deepEqual(Object.keys(project.tree.ServerScriptService), language === "luau" ? ["Server"] : ["server"]);
		for (const folder of ["src/server", "src/client", "src/shared"]) assert.ok(fs.statSync(path.join(dir, folder)));
		for (const file of ["README.md", ".gitignore", "AGENTS.md", "mise.toml", ".baseplate/tooling/tasks.toml"]) {
			assert.ok(fs.existsSync(path.join(dir, file)), file);
		}
		for (const absent of [
			"world",
			"tests",
			"src/app",
			"src/features",
			"src/game",
			"src/platform",
			"default.rogen.json",
			"wally.toml",
			"jest.config.ts",
			".github/renovate.json",
			".agents/skills/write-tests",
			".agents/skills/build-ui",
			".agents/skills/add-feature",
		]) {
			assert.ok(!fs.existsSync(path.join(dir, absent)), `${absent} is the starter's`);
		}
		const record = recordOf(dir);
		assert.equal(record.start, "empty");
		assert.equal(record.language, language);
		assert.equal(record.name, "game");
		assert.equal(record.addOns, undefined, "an empty project has no add-ons to record");
		// The kit's packages are the tooling's own, with their own lockfile and release-age wait.
		const tooling = JSON.parse(read(dir, ".baseplate/tooling/package.json")).devDependencies;
		assert.ok(tooling["cross-spawn"] && tooling["lint-staged"] && tooling["rbx-forge"], "the kit's packages");
		assert.ok(fs.existsSync(path.join(dir, ".baseplate/tooling/pnpm-lock.yaml")));
		// It installs only what it uses, never Rogen or the starter's checks; Biome comes from mise, where it has a biome.json.
		assert.ok(!fs.existsSync(path.join(dir, ".baseplate/tooling/packages")), `${language}: the groups it installs`);
		assert.equal(fs.existsSync(path.join(dir, "biome.json")), language === "typescript");
		assert.equal(/^"aqua:biomejs\/biome" = /m.test(read(dir, "mise.toml")), language === "typescript");
		assert.equal(read(dir, "mise.lock").includes('[[tools."aqua:biomejs/biome"]]'), language === "typescript");
		assert.match(read(dir, ".baseplate/tooling/pnpm-workspace.yaml"), /^minimumReleaseAge: 20160$/m);
		if (language === "luau") {
			for (const file of [
				"package.json",
				"pnpm-lock.yaml",
				"pnpm-workspace.yaml",
				"tsconfig.json",
				"tsconfig.node.json",
			]) {
				assert.ok(!fs.existsSync(path.join(dir, file)), `a Luau project has no ${file}`);
			}
		} else {
			// Made outside any workspace, the project needs its own pnpm settings: the two-week wait, and roblox-ts's hoisting.
			const pkg = pkgOf(dir);
			assert.equal(pkg.name, "game");
			assert.equal(pkg.baseplate, undefined, "the record isn't in package.json");
			const workspace = read(dir, "pnpm-workspace.yaml");
			assert.match(workspace, /^minimumReleaseAge: 20160$/m);
			assert.doesNotMatch(workspace, /rogen|rbx-forge/, "the kit's packages aren't the project's");
			assert.match(workspace, /^nodeLinker: hoisted$/m);
			for (const kit of ["cross-spawn", "lint-staged", "rbx-forge", "@ldgerrits/rogen", "typescript-language-server"]) {
				assert.ok(!pkg.devDependencies[kit], `${kit} is in .baseplate/tooling`);
			}
			assert.ok(!fs.existsSync(path.join(dir, "tsconfig.node.json")));
		}
		const mise = read(dir, "mise.toml");
		assert.match(mise, /rojo-rbx\/rojo/);
		assert.doesNotMatch(mise, /wally|rbx-merge|roblox-engine-emulator|roblox-ui-renderer|roblox-object-renderer/);
		const base = read(path.join(TEMPLATE, language, "base"), "mise.toml");
		for (const [, tool, version] of mise.matchAll(/^"?([\w:/.-]+)"? = "([^"]+)"$/gm)) {
			assert.ok(
				base.includes(`"${tool}" = "${version}"`) || base.includes(`${tool} = "${version}"`),
				`${tool} is pinned as base pins it`,
			);
		}
	});

	test(`${language}: an empty project ships a mise.lock of the tools its mise.toml pins, so mise install works`, () => {
		const { dir } = made();
		const lock = read(dir, "mise.lock");
		const locked = [...lock.matchAll(/^\[\[tools\.(?:"([^"]+)"|(\w+))\]\]$/gm)].map((match) => match[1] ?? match[2]);
		const tools = /^\[tools\]\n([\s\S]*?)\n\n/m.exec(read(dir, "mise.toml"))?.[1] ?? "";
		const pinned = [...tools.matchAll(/^(?:"([^"]+)"|(\w+)) = /gm)].map((match) => match[1] ?? match[2]);
		assert.deepEqual(locked.sort(), pinned.sort());
		const base = read(path.join(TEMPLATE, language, "base"), "mise.lock");
		for (const block of lock.split(/\n(?=\[\[tools\.)/).slice(1))
			assert.ok(base.includes(block.trim()), "as base locks it");
	});

	test(`${language}: an empty project's tasks leave out what only the starter has`, () => {
		const { dir } = made();
		const tasks = read(dir, ".baseplate/tooling/tasks.toml");
		for (const kept of ["check", "dev", "studio", "where", "doctor", "install"])
			assert.match(tasks, new RegExp(`^\\[${kept}\\]$`, "m"), kept);
		for (const left of ["ui", "test:engine", "sync", "render", "publish", "assets"]) {
			assert.doesNotMatch(tasks, new RegExp(`^\\["?${left}"?\\]$`, "m"), left);
		}
	});

	test(`${language}: an empty project's skills and AGENTS.md say nothing of the starter`, () => {
		const { dir } = made();
		const skills = fs.readdirSync(path.join(dir, ".agents", "skills")).sort();
		assert.deepEqual(skills, ["drive-studio", "edit-world", "release", "upgrade"]);
		const docs = ["AGENTS.md", "README.md", ...skills.map((skill) => `.agents/skills/${skill}/SKILL.md`)];
		for (const file of docs) {
			const text = read(dir, file);
			assert.doesNotMatch(text, STARTER_WORDS, file);
			assert.doesNotMatch(text, /<!--/, `${file}: no marker is left`);
		}
		const agents = read(dir, "AGENTS.md");
		assert.match(agents, /^## Where code goes$/m);
		assert.match(agents, /default\.project\.json/);
		assert.ok(agents.split(/\s+/).length < 1700, "it is shorter than the starter's");
		for (const rule of ["`layers`", "`naming`", "`startByName`"]) assert.ok(!agents.includes(rule), rule);
	});

	test(`${language}: an empty project's texts name no tool or file it doesn't have`, () => {
		const { dir } = made();
		const has = (file: string) => fs.existsSync(path.join(dir, file));
		const files = [
			"AGENTS.md",
			"README.md",
			".agents/skills/*/SKILL.md",
			".cursor/rules/*.mdc",
			".github/instructions/*.md",
			".github/workflows/*.yml",
			".devcontainer/devcontainer.json",
			".agents/hooks/cloud-setup.sh",
			"mise.toml",
		].flatMap((pattern) => filesMatching(dir, pattern));
		// What the project lacks, and the words that name it.
		const absent: [string, RegExp][] = [
			["Renovate", /renovate/i],
			["Mesa", /mesa/i],
			["Rogen", /rogen/i],
			["tests, stories and their tools", /\bree\b|\brur\b|\bror\b|jest|\bstor(y|ies)\b/i],
			...(has("wally.toml") ? [] : ([["Wally", /wally/i]] as [string, RegExp][])),
			...(has("biome.json") ? [] : ([["Biome", /biome/i]] as [string, RegExp][])),
			...(has("world") ? [] : ([["rbx-merge", /rbx-merge/i]] as [string, RegExp][])),
		];
		const problems: string[] = [];
		const check = (where: string, text: string) => {
			for (const [what, pattern] of absent) {
				const found = pattern.exec(text);
				if (found !== null) problems.push(`${where} names ${what} (${found[0]})`);
			}
		};
		for (const file of files) {
			let text = read(dir, file);
			// AGENTS.md's Tests and Packages sections tell what to propose and add; they name what isn't there yet.
			// A rule file's front matter holds the globs that bring it in, such as wally.toml.
			if (/^\.(cursor|github)\//.test(file)) text = text.replace(/^---\n[\s\S]*?\n---\n/, "");
			if (file === "AGENTS.md") text = text.replace(/^## (Tests|Packages)\n[\s\S]*?(?=^## |(?![\s\S]))/gm, "");
			check(file, text);
		}
		const tasks = read(dir, ".baseplate/tooling/tasks.toml");
		for (const [, description] of tasks.matchAll(/^description = "(.*)"$/gm))
			check("a task's description", description ?? "");
		assert.deepEqual(problems, []);
	});

	test(`${language}: every file of an empty project's tooling is used by something in the project`, () => {
		const { dir } = made();
		const all = walk(dir).filter((file) => !/^(\.baseplate\/docs|node_modules)\//.test(file));
		const texts = new Map(all.map((file) => [file, read(dir, file)]));
		const unused = all
			.filter((file) => file.startsWith(".baseplate/tooling/"))
			// pnpm reads its own files beside package.json: the lockfile and its settings.
			.filter((file) => !/^\.baseplate\/tooling\/pnpm-(lock|workspace)\.yaml$/.test(file))
			.filter((file) => {
				const name = path.posix.basename(file);
				// A script named by its path without the extension, as the check names its Luau files.
				const stem = file.replace(/^\.baseplate\/tooling\//, "").replace(/\.[^./]+$/, "");
				return ![...texts].some(([other, text]) => other !== file && (text.includes(name) || text.includes(stem)));
			});
		assert.deepEqual(unused, []);
	});

	test(`${language}: sync changes nothing in an empty project`, () => {
		const { dir } = made();
		const run = spawnSync("node", [CLI, "sync", "--check"], {
			cwd: dir,
			encoding: "utf8",
			env: { ...process.env, ...GIT_IDENTITY },
		});
		assert.equal(run.status, 0, run.stdout + run.stderr);
	});

	if (language === "luau") {
		test("luau: sync reads an empty project's own files, so a wally.toml added since changes AGENTS.md", () => {
			const { dir } = made();
			assert.match(read(dir, "AGENTS.md"), /This project has no Roblox packages yet/);
			fs.writeFileSync(
				path.join(dir, "wally.toml"),
				'[package]\nname = "a/b"\nversion = "0.1.0"\nregistry = "x"\nrealm = "shared"\n\n[dependencies]\n',
			);
			saveRecord(dir, { ...recordOf(dir), version: "0.0.1" });
			const run = spawnSync("node", [CLI, "sync"], {
				cwd: dir,
				encoding: "utf8",
				env: { ...process.env, ...GIT_IDENTITY },
			});
			assert.equal(run.status, 0, run.stdout + run.stderr);
			const agents = read(dir, "AGENTS.md");
			assert.match(agents, /add one to `wally\.toml` under `\[dependencies\]`/);
			assert.doesNotMatch(agents, /This project has no Roblox packages yet/);
		});
	}

	test(`${language}: an empty project takes the answers it already has`, () => {
		const { result } = made("--managed", "partial", "--places", "single");
		assert.equal(result.start, "empty");
	});

	test(`${language}: an empty project refuses the starter's questions, saying why`, () => {
		const cwd = tempDir();
		for (const [flags, message] of [
			[["--ui", "vide"], /takes no add-on flags \(--ui\)/],
			[["--managed", "full"], /can't keep the map in files \(--managed full\)/],
			[["--places", "multi"], /can't have several places \(--places multi\)/],
		] as const) {
			const run = create(cwd, "refused", "--language", language, "--start", "empty", ...flags);
			assert.equal(run.status, 1, flags.join(" "));
			assert.match(JSON.parse(run.stdout.trim().split("\n").at(-1) ?? "{}").error, message);
			assert.ok(!fs.existsSync(path.join(cwd, "refused")), "nothing is created");
		}
	});
}

test("the CLI says which start is the default, and takes no other", () => {
	const help = spawnSync("node", [CLI, "--help"], { encoding: "utf8" }).stdout.replace(/\s+/g, " ");
	assert.match(help, /--start <kind> what to start from: a starter game.* an empty project.*\(default: starter\)/);
	const wrong = spawnSync("node", [CLI, "x", "--start", "tiny", "--json"], { encoding: "utf8" });
	assert.notEqual(wrong.status, 0);
});

test("a game made before the start question records add-ons and is a starter: it syncs as one", () => {
	const cwd = tempDir();
	const run = create(cwd, "game", "--language", "luau");
	assert.equal(run.status, 0, run.stderr);
	const dir = path.join(cwd, "game");
	const { start, ...rest } = recordOf(dir);
	assert.equal(start, "starter");
	saveRecord(dir, rest);
	const sync = spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" });
	assert.equal(sync.status, 0, sync.stdout);
	assert.equal(modelOf(dir).starter, true);
});

test("an empty project's own flags are checked by emptyProblem alone", () => {
	assert.equal(emptyProblem({}), undefined);
	assert.match(emptyProblem({ ui: "react", state: "charm" }) ?? "", /\(--ui, --state\)/);
	assert.equal(emptyProblem({ managed: "partial", places: "single" }), undefined, "what it has already");
	assert.match(emptyProblem({ managed: "partial", ui: "vide" }) ?? "", /\(--ui\)/, "only what it can't take");
});

for (const { value: language } of languages) {
	const base = path.join(TEMPLATE, language, "base");
	const agents = fs.readFileSync(path.join(base, "AGENTS.md"), "utf8");

	test(`${language}: every condition in AGENTS.md names a field of the model, with a value of its type`, () => {
		const model = modelOf(base);
		const conditions = conditionsIn(agents);
		assert.ok(conditions.length > 0);
		for (const condition of conditions) {
			for (const [field, value] of Object.entries(condition)) {
				const have = fieldOf(model, field);
				assert.notEqual(have, undefined, `the model has no field ${field}`);
				assert.equal(typeof value, typeof have, `${field} is a ${typeof have}`);
			}
		}
	});

	test(`${language}: an empty project keeps the kit's sections and none of the starter's`, () => {
		const dir = tempDir();
		fs.mkdirSync(path.join(dir, "src", "shared"), { recursive: true });
		fs.mkdirSync(path.join(dir, ".baseplate"));
		saveRecord(dir, { language, start: "empty" });
		fs.writeFileSync(path.join(dir, "mise.toml"), "");
		fs.copyFileSync(
			path.join(TEMPLATE, language, "empty", "default.project.json"),
			path.join(dir, "default.project.json"),
		);
		const model = modelOf(dir);
		assert.equal(model.starter, false);
		const text = composeAgents(agents, model, generatedAgents(dir, model, "coin-rush"));
		assert.match(text, /^# coin-rush\n/);
		const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
		assert.deepEqual(headings.slice(0, 5), [
			"Look it up, don't recall it",
			"Checking your work",
			"Skills",
			"Where code goes",
			"Tests",
		]);
		assert.doesNotMatch(text, STARTER_WORDS);
		assert.doesNotMatch(text, /<!--/);
	});

	test(`${language}: a starter keeps every section, with the lines its model holds and no marker`, () => {
		const text = composeAgents(
			agents,
			{ starter: true, generator: "rogen", tools: { wally: true } } as unknown as Model,
			{
				intro: "",
				sections: {},
			},
		);
		assert.doesNotMatch(text, /<!-- (kit|when)/);
		assert.match(text, /^## Rogen$/m);
		assert.match(text, /<!-- rogen -->/, "Rogen's own markers stay");
		assert.match(text, /^## Player data$/m);
		assert.match(text, /^- `add-feature`:/m);
	});
}

test("a section and a line are kept by their markers, and a starter keeps every section", () => {
	const text = [
		"# game",
		"",
		"Intro of the starter.",
		"",
		"## Kit",
		"<!-- kit -->",
		"",
		"Always.",
		"Only a starter. <!-- when: starter=true -->",
		"Only an empty project. <!-- when: starter=false -->",
		"",
		"## Partial",
		"<!-- kit when: managed=partial -->",
		"",
		"Where Studio keeps the map.",
		"",
		"## Starter's",
		"",
		"The layers.",
		"",
	].join("\n");
	const generated = { intro: "# mine\n\nGenerated.", sections: {} };
	const empty = { starter: false, managed: "partial" } as unknown as Model;
	assert.equal(
		composeAgents(text, empty, generated),
		"# mine\n\nGenerated.\n\n## Kit\n\nAlways.\nOnly an empty project.\n\n## Partial\n\nWhere Studio keeps the map.\n",
	);
	assert.ok(!composeAgents(text, { ...empty, managed: "full" } as Model, generated).includes("## Partial"));
	const starter = { starter: true, managed: "full" } as unknown as Model;
	assert.equal(
		composeAgents(text, starter, generated),
		"# game\n\nIntro of the starter.\n\n## Kit\n\nAlways.\nOnly a starter.\n\n## Partial\n\nWhere Studio keeps the map.\n\n## Starter's\n\nThe layers.\n",
	);
	assert.deepEqual(parseCondition("starter=false, tools.wally=true"), { starter: false, "tools.wally": true });
	assert.deepEqual(parseCondition("generator=none"), { generator: "none" });
});
