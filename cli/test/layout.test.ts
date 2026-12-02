import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { makeRojoLayout, rewritePaths } from "../src/domain/layout/rojo-layout.ts";
import { sideFirstPath } from "../src/domain/layout/sides-first.ts";
import { LEFTOVERS } from "../src/domain/layout/text.ts";
import { create, recordOf, tempDir } from "./helpers.ts";

const LANGUAGES = ["luau", "typescript"] as const;

const filesUnder = (dir: string, skip: RegExp): string[] =>
	fs
		.readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
		.filter((file) => !skip.test(file));

test("a file's place in the Rojo layout puts its side first", () => {
	assert.equal(sideFirstPath("app/server/Main.server.luau"), "server/app/Main.server.luau");
	assert.equal(sideFirstPath("features/shop/client/ui/ShopPanel.luau"), "client/features/shop/ui/ShopPanel.luau");
	assert.equal(sideFirstPath("platform/loader/shared/Loader.luau"), "shared/platform/loader/Loader.luau");
	assert.throws(() => sideFirstPath("features/shop/ShopService.luau"), /no side to put it in/);
});

test("the paths a text names are rewritten, and the ones it can't are left", () => {
	assert.equal(
		rewritePaths("`src/features/<feature>/server/<Name>Service.luau` and `app/client/Start.luau`"),
		"`src/server/features/<feature>/<Name>Service.luau` and `src/client/app/Start.luau`",
	);
	assert.equal(
		rewritePaths('Flamework.addPathsGlob("src/**/server/*-service.ts");'),
		'Flamework.addPathsGlob("src/server/**/*-service.ts");',
	);
	assert.equal(rewritePaths("`ServerScriptService.features.shop`"), "`ServerScriptService.features.shop`");
	assert.equal(rewritePaths("src/game/assets/shared/Assets.luau"), "src/shared/game/assets/Assets.luau");
});

test("makeRojoLayout fails where the template's text is gone", () => {
	const dir = tempDir();
	fs.mkdirSync(path.join(dir, "src"));
	assert.throws(() => makeRojoLayout(dir, "luau", "x", {}), /ENOENT|no longer|no Rogen section/);
});

test("refuses the Rojo layout with several places, with the reason", () => {
	for (const language of LANGUAGES) {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--layout", "rojo", "--places", "multi");
		assert.equal(run.status, 1);
		assert.match(JSON.parse(run.stdout).error, /--layout rojo can't have several places/);
		assert.ok(!fs.existsSync(path.join(cwd, "my-game")), "nothing is created");
	}
});

for (const language of LANGUAGES) {
	test(`${language}: the Rojo layout is a game with the side first, no Rogen, and its project file by hand`, () => {
		const cwd = tempDir();
		const run = create(cwd, "my-game", "--no-git", "--language", language, "--layout", "rojo");
		assert.equal(run.status, 0, run.stderr + run.stdout);
		const dir = path.join(cwd, "my-game");
		assert.equal(recordOf(dir).addOns.layout, "rojo");
		const src = filesUnder(path.join(dir, "src"), /^$/);
		assert.ok(src.length > 0);
		assert.ok(
			src.every((file) => /^(server|client|shared)\/(app|features|game|platform)\//.test(file)),
			src.join("\n"),
		);
		assert.equal(fs.existsSync(path.join(dir, "default.rogen.json")), false);
		const project = JSON.parse(fs.readFileSync(path.join(dir, "default.project.json"), "utf8"));
		const out = language === "typescript" ? "out" : "src";
		assert.deepEqual(project.tree.ServerScriptService.$path, { optional: `${out}/server` });
		assert.equal(project.tree.ServerScriptService.$ignoreUnknownInstances, true);
		assert.deepEqual(project.tree.StarterPlayer.StarterPlayerScripts.$path, { optional: `${out}/client` });
		assert.equal(project.tree.StarterPlayer.StarterPlayerScripts.$ignoreUnknownInstances, true);
		assert.ok(fs.readFileSync(path.join(dir, ".gitignore"), "utf8").includes("\n!/default.project.json\n"));
		assert.equal(fs.existsSync(path.join(dir, ".baseplate/tooling/packages/rogen")), false, "no Rogen group");
		assert.doesNotMatch(fs.readFileSync(path.join(dir, "mise.toml"), "utf8"), /packages\/rogen/);
	});

	test(`${language}: no text of a Rojo-layout game names Rogen or Rogen's layout, for any add-on set`, () => {
		const found: string[] = [];
		const extras = path.join(import.meta.dirname, "..", "template", language, "extras");
		const alone = fs
			.readdirSync(extras)
			.filter((question) => !["layout", "places"].includes(question))
			.flatMap((question) =>
				fs
					.readdirSync(path.join(extras, question))
					.filter((choice) => fs.existsSync(path.join(extras, question, choice, "addon.json")))
					.map((choice) => [`--${question}`, choice]),
			);
		const together =
			language === "luau"
				? ["--ui", "react", "--state", "reflex", "--data", "lapis", "--components", "jecs"]
				: ["--ui", "vide", "--state", "charm", "--data", "profilestore", "--components", "jecs"];
		const sets = [[], ["--managed", "full", "--assets", "asphalt"], together, ...alone];
		if (language === "typescript") sets.push(["--ui", "react", "--state", "reflex", "--components", "flamework"]);
		for (const flags of sets) {
			const cwd = tempDir();
			const run = create(cwd, "my-game", "--no-git", "--language", language, "--layout", "rojo", ...flags);
			assert.equal(run.status, 0, run.stderr + run.stdout);
			const dir = path.join(cwd, "my-game");
			const texts = filesUnder(
				dir,
				/(^|\/)(world|node_modules|docs|tooling)\/|\.lock$|\.yaml$|agent-files\.json|(?<!^rbx-forge\.config)\.(luau|ts|tsx)$/,
			);
			for (const file of texts) {
				const text = fs.readFileSync(path.join(dir, file), "utf8");
				for (const pattern of LEFTOVERS) {
					const hit = pattern.exec(text);
					if (hit !== null) found.push(`${flags.join(" ")}: ${file}: ${hit[0]}`);
				}
			}
		}
		assert.deepEqual(found, []);
	});
}
