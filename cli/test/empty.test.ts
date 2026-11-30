import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { languages } from "../src/domain/add-ons/language.ts";
import { emptyProblem } from "../src/domain/game/start.ts";
import { composeAgents, conditionsIn, generatedAgents, parseCondition } from "../src/domain/kit/agents.ts";
import { fieldOf, type Model, modelOf } from "../src/domain/kit/kit.ts";
import { CLI, create, GIT_IDENTITY, tempDir } from "./helpers.ts";

const TEMPLATE = path.resolve(import.meta.dirname, "../template");
const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const pkgOf = (dir: string) => JSON.parse(read(dir, "package.json")) as Record<string, any>;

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
		const pkg = pkgOf(dir);
		assert.equal(pkg.baseplate.start, "empty");
		assert.equal(pkg.baseplate.language, language);
		assert.equal(pkg.baseplate.addOns, undefined, "an empty project has no add-ons to record");
		assert.equal(pkg.name, "game");
		// Made outside any workspace, the project needs its own pnpm settings: the two-week wait, and roblox-ts's hoisting.
		const workspace = read(dir, "pnpm-workspace.yaml");
		assert.match(workspace, /^minimumReleaseAge: 20160$/m);
		assert.doesNotMatch(workspace, /rogen/);
		assert.equal(/^nodeLinker: hoisted$/m.test(workspace), language === "typescript");
		assert.ok(
			pkg.devDependencies["cross-spawn"] && pkg.devDependencies["lint-staged"] && pkg.devDependencies["rbx-forge"],
		);
		assert.ok(!pkg.devDependencies["@ldgerrits/rogen"], "no Rogen");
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

	test(`${language}: sync changes nothing in an empty project`, () => {
		const { dir } = made();
		const run = spawnSync("node", [CLI, "sync", "--check"], {
			cwd: dir,
			encoding: "utf8",
			env: { ...process.env, ...GIT_IDENTITY },
		});
		assert.equal(run.status, 0, run.stdout + run.stderr);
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
	const pkg = pkgOf(dir);
	const { start, ...rest } = pkg.baseplate;
	assert.equal(start, "starter");
	fs.writeFileSync(path.join(dir, "package.json"), `${JSON.stringify({ ...pkg, baseplate: rest }, undefined, "\t")}\n`);
	const sync = spawnSync("node", [CLI, "sync", "--check"], { cwd: dir, encoding: "utf8" });
	assert.equal(sync.status, 0, sync.stdout);
	assert.equal(modelOf(dir).starter, true);
});

test("an empty project's own flags are checked by emptyProblem alone", () => {
	assert.equal(emptyProblem({}), undefined);
	assert.match(emptyProblem({ ui: "react", state: "charm" }) ?? "", /\(--ui, --state\)/);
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
		fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ baseplate: { language, start: "empty" } }));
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
