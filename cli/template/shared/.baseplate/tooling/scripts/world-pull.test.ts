import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gitEnv } from "../lib/spawn.ts";
import { worldAt } from "./world-merge.ts";
import {
	downloadPlace,
	type Fetch,
	namedNodes,
	olderPlace,
	parsePullArgs,
	placeChanged,
	placeIn,
} from "./world-pull.ts";

const WORLD = path.join(import.meta.dirname, "../../../world");
const skip = fs.existsSync(WORLD) ? false : "each place has its own world";
const SCRIPT = path.join(import.meta.dirname, "world-pull.ts");

test("parsePullArgs takes a link, an ID or a file, or nothing for the places it knows", () => {
	const none = { from: undefined, version: undefined, base: undefined, forget: false, help: false };
	assert.deepEqual(parsePullArgs([]), none);
	assert.deepEqual(parsePullArgs(["123", "--version", "7", "--base", "v1.2.0"]), {
		...none,
		from: "123",
		version: "7",
		base: "v1.2.0",
	});
	assert.throws(() => parsePullArgs(["map.rbxl", "--version", "7"]), /goes with a place's link or ID/);
	assert.throws(() => parsePullArgs(["123", "--version", "new"]), /takes the number of a version/);
	assert.throws(() => parsePullArgs(["--base", "v1"]), /--base goes with/);
	assert.throws(() => parsePullArgs(["1", "2"]), /Give one place/);
});

test("placeIn reads the place's ID from a link, and leaves an ID or a file alone", () => {
	assert.equal(placeIn("https://www.roblox.com/games/123/My-Map?x=1"), "123");
	assert.equal(placeIn("roblox.com/nl/games/123"), "123");
	assert.equal(placeIn("https://create.roblox.com/dashboard/creations/experiences/9/places/123/configure"), "123");
	assert.equal(placeIn("https://www.roblox.com/games/start?placeId=123"), "123");
	assert.equal(placeIn("123"), "123");
	assert.equal(placeIn("maps/games/5.rbxl"), "maps/games/5.rbxl");
	assert.throws(
		() => placeIn("https://create.roblox.com/dashboard/creations/experiences/9/overview"),
		/open the place/,
	);
});

function roblox(answers: Response[]) {
	const asked: { url: string; key: string | null }[] = [];
	const get: Fetch = async (url, init) => {
		asked.push({ url, key: new Headers(init?.headers).get("x-api-key") });
		return answers.shift() as Response;
	};
	return { asked, get };
}

test("a place is downloaded by the link Open Cloud gives, which doesn't get the key", async () => {
	const { asked, get } = roblox([
		Response.json({ location: "https://cdn.example/file" }),
		new Response("<roblox!place"),
	]);
	assert.equal((await downloadPlace("123", "7", "secret", get)).toString(), "<roblox!place");
	assert.deepEqual(asked, [
		{ url: "https://apis.roblox.com/asset-delivery-api/v1/assetId/123/version/7", key: "secret" },
		{ url: "https://cdn.example/file", key: null },
	]);
});

test("a place that can't be downloaded says what to do", async () => {
	const refused = (status: number) => roblox([new Response("{}", { status })]).get;
	await assert.rejects(downloadPlace("123", undefined, ""), /needs ROBLOX_ASSET_DELIVERY_API_KEY in \.env/);
	await assert.rejects(downloadPlace("123", undefined, "k", refused(403)), /legacy-asset:manage/);
	await assert.rejects(downloadPlace("123", undefined, "k", refused(404)), /no place 123/);
	const image = roblox([Response.json({ location: "https://cdn.example/file" }), new Response("PNG")]).get;
	await assert.rejects(downloadPlace("123", undefined, "k", image), /isn't a place/);
});

test("placeChanged reads the place's date through its experience, and gives none when Roblox doesn't", async () => {
	const { asked, get } = roblox([
		Response.json({ universeId: 9 }),
		Response.json({ updateTime: "2026-12-20T14:02:33.5Z" }),
	]);
	assert.equal((await placeChanged("123", "k", get))?.toISOString(), "2026-12-20T14:02:33.500Z");
	assert.deepEqual(
		asked.map(({ url }) => url),
		[
			"https://apis.roblox.com/universes/v1/places/123/universe",
			"https://apis.roblox.com/cloud/v2/universes/9/places/123",
		],
	);
	assert.equal(await placeChanged("123", "k", roblox([Response.json({ universeId: null })]).get), undefined);
	const refused = roblox([Response.json({ universeId: 9 }), new Response("{}", { status: 403 })]).get;
	assert.equal(await placeChanged("123", "k", refused), undefined);
	const offline: Fetch = () => Promise.reject(new Error("offline"));
	assert.equal(await placeChanged("123", "k", offline), undefined);
});

test("olderPlace names the commits that changed world/ after the place, and is silent when none did", () => {
	const log = "2026-12-21T10:00:00+01:00\tabc1234 Add a bridge\n2026-12-20T15:00:00+01:00\tdef5678 Move the spawn";
	const warning = olderPlace(new Date("2026-12-20T14:02:33Z"), log) ?? "";
	assert.match(warning, /changed on 2026-12-20 14:02 UTC[\s\S]*\n {2}abc1234 Add a bridge\n[\s\S]*--base/);
	assert.doesNotMatch(warning, /def5678/, "15:00 in +01:00 is 14:00 UTC");
	assert.equal(olderPlace(new Date("2026-12-22T00:00:00Z"), log), undefined);
	assert.equal(olderPlace(new Date("2026-12-22T00:00:00Z"), ""), undefined);
});

const EDIT = `
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local game = roblox.deserializePlace(fs.readFile(process.args[1]))
for _, edit in serde.decode("json", process.args[3]) do
	local at = game
	for part in string.gmatch(edit.at, "[^.]+") do
		at = at:FindFirstChild(part)
	end
	if edit.set then
		for name, value in edit.set do
			at[name] = value
		end
	elseif edit.delete then
		at:Destroy()
	else
		local instance = roblox.Instance.new(edit.class or "Part")
		instance.Name = edit.add
		if instance.ClassName == "Part" then
			instance.Anchored = true
			instance.CFrame = roblox.CFrame.new(20 * string.byte(edit.add), 100 * #edit.add, edit.z or 0)
		else
			instance:SetAttribute("Endless", math.huge)
		end
		instance.Parent = at
	end
end
fs.writeFile(process.args[2], roblox.serializePlace(game))
`;

/** Roblox's side: a place is the file named by its ID. */
const ROBLOX = `import fs from "node:fs";
globalThis.fetch = async (url) => {
	const id = /(\\d+)$/.exec(url)?.[1];
	if (url.includes("asset-delivery")) return Response.json({ location: "https://cdn.example/" + id });
	if (url.startsWith("https://cdn.example/")) return new Response(fs.readFileSync(id + ".rbxl"));
	if (url.endsWith("/universe")) return Response.json({ universeId: 9 });
	return Response.json({ updateTime: process.env.PLACE_TIME });
};
`;

type Edit =
	| { at: string; add: string; class?: string; z?: number }
	| { at: string; delete: true }
	| { at: string; set: Record<string, unknown> };

function gameWithMap() {
	const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "world-pull-")));
	const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}) => {
		const result = spawnSync(command, args, {
			cwd: top,
			encoding: "utf8",
			env: gitEnv({ ROOT: top, ROBLOX_ASSET_DELIVERY_API_KEY: "k", PLACE_TIME: "2100-01-01T00:00:00Z", ...env }),
		});
		return { status: result.status, output: `${result.stdout}${result.stderr}${result.error?.message ?? ""}` };
	};
	const must = (command: string, args: string[]) => {
		const result = run(command, args);
		assert.equal(result.status, 0, `${command} ${args.join(" ")}: ${result.output}`);
		return result.output;
	};
	const file = (name: string) => path.join(top, name);
	fs.cpSync(WORLD, file("world"), { recursive: true });
	const { tree } = JSON.parse(fs.readFileSync(path.join(WORLD, "default.project.json"), "utf8"));
	const mapped = JSON.parse(JSON.stringify(tree).replaceAll('"$path":"', '"$path":"world/'));
	fs.writeFileSync(file("game.project.json"), JSON.stringify({ name: "g", tree: mapped }));
	fs.writeFileSync(
		file("rbx-forge.config.ts"),
		`export default {
	projectType: "luau",
	rojoProjectPath: "world/default.project.json",
	syncback: { inputPath: "build/world.rbxl", projectPath: "world/default.project.json" },
};\n`,
	);
	fs.writeFileSync(file(".gitignore"), ".forge\n.rbxmerge\n*.rbxl\n");
	fs.writeFileSync(file("edit.luau"), EDIT);
	fs.writeFileSync(file("roblox.mjs"), ROBLOX);
	must("git", ["init", "-q"]);
	// Git for Windows' default, so everything a checkout or an undo writes gets other line endings.
	must("git", ["config", "core.autocrlf", "true"]);
	const commit = (message: string) => {
		must("git", ["add", "-A"]);
		must("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-qm", message]);
	};
	commit("base");
	return {
		commit,
		must,
		file,
		/** Builds a place from world/ as it is now. */
		publish: (id: string) => must("rojo", ["build", "world/default.project.json", "--output", `${id}.rbxl`]),
		edit: (id: string, edits: Edit[]) =>
			must("lune", ["run", "edit", `${id}.rbxl`, `${id}.rbxl`, JSON.stringify(edits)]),
		pull: (args: string[], env?: NodeJS.ProcessEnv) =>
			run(process.execPath, ["--import", "./roblox.mjs", SCRIPT, ...args], env),
		has: (name: string) => fs.readdirSync(file("world/Workspace")).some((held) => held.startsWith(`${name}.`)),
		gravity: () =>
			JSON.parse(fs.readFileSync(file("world/workspace.project.json"), "utf8")).tree.$properties.Gravity as number,
		done: () => fs.rmSync(top, { recursive: true, force: true }),
	};
}

test("a first pull adds and updates, and later ones bring in what changed in each place since", { skip }, () => {
	const game = gameWithMap();
	const pulled = (...args: string[]) => {
		const result = game.pull(args);
		assert.equal(result.status, 0, result.output);
		return result.output;
	};
	try {
		game.publish("1");
		game.publish("2");
		game.edit("1", [
			{ at: "Workspace", add: "Town" },
			{ at: "Workspace", add: "Bench" },
			{ at: "ServerStorage", add: "Kept", class: "Folder" },
			{ at: "ReplicatedStorage", add: "Loose", class: "Folder" },
		]);
		game.edit("2", [
			{ at: "Workspace", add: "Arena" },
			{ at: "Workspace.SpawnLocation", delete: true },
		]);

		const first = pulled("1");
		assert.match(first, /ReplicatedStorage\.Loose \(Folder\)/, "what nothing maps is named");
		assert.match(first, /ServerStorage\.Kept's attribute Endless is missing, not inf/, "and what the files can't hold");
		assert.ok(game.has("Town"));
		assert.match(game.pull(["2"]).output, /aren't committed:[\s\S]*Town/);
		game.commit("town");

		assert.match(pulled("https://www.roblox.com/games/2/Arena"), /they stay[\s\S]*SpawnLocation[\s\S]*Town/);
		assert.ok(game.has("Arena") && game.has("Town") && game.has("Bench") && game.has("SpawnLocation"));
		game.commit("arena");

		game.edit("1", [
			{ at: "Workspace.Bench", delete: true },
			{ at: "Workspace", set: { Gravity: 50 } },
		]);
		game.edit("2", [{ at: "Workspace", add: "Gate" }]);
		assert.match(pulled(), /games\/1\n[\s\S]*games\/2\n/);
		assert.equal(game.has("Bench"), false, "deleted in the place that had it");
		assert.ok(game.has("Gate") && game.has("Town") && game.has("Arena") && game.has("SpawnLocation"));
		assert.equal(game.gravity(), 50, "the second place's unchanged settings don't undo the first's");
		game.commit("both");
		assert.match(pulled(), /same as in the last commit/);
		assert.equal(game.must("git", ["status", "--porcelain"]), "");
	} finally {
		game.done();
	}
});

test("a place with only a map in it is pulled, and takes nothing else from the game", { skip }, () => {
	const game = gameWithMap();
	try {
		game.publish("1");
		const services = ["Lighting", "Teams", "StarterGui", "SoundService", "TextChatService", "HttpService"];
		game.edit("1", [
			...services.map((at): Edit => ({ at, delete: true })),
			{ at: "ReplicatedStorage.Assets", delete: true },
			{ at: "Workspace", add: "Town" },
		]);
		const pulled = game.pull(["1"]);
		assert.equal(pulled.status, 0, pulled.output);
		assert.match(game.must("git", ["status", "--porcelain", "world"]), /^\?\? world\/Workspace\/Town\.\w+\n$/);
	} finally {
		game.done();
	}
});

test("namedNodes lists what the project files name, also those they lead to", { skip }, () => {
	const nodes = namedNodes(path.join(WORLD, "default.project.json")).map((names) => names.join("."));
	for (const name of ["Workspace", "ReplicatedStorage.Assets", "StarterPlayer.StarterPlayerScripts"]) {
		assert.ok(nodes.includes(name), name);
	}
	assert.equal(new Set(nodes).size, nodes.length);
});

test("a pull keeps what this branch changed, and stops on what both changed until it is resolved", { skip }, () => {
	const game = gameWithMap();
	const setGravity = (value: number) => {
		const file = game.file("world/workspace.project.json");
		const project = JSON.parse(fs.readFileSync(file, "utf8"));
		project.tree.$properties.Gravity = value;
		fs.writeFileSync(file, `${JSON.stringify(project, null, "\t")}\n`);
	};
	try {
		game.publish("1");
		game.edit("1", [
			{ at: "Workspace", add: "Town" },
			{ at: "Workspace", set: { Gravity: 100 } },
		]);
		assert.equal(game.pull(["1"]).status, 0);
		game.commit("pulled");

		setGravity(20);
		game.commit("ours");
		game.edit("1", [{ at: "Workspace", add: "Gate" }]);
		assert.equal(game.pull([]).status, 0);
		assert.ok(game.has("Gate"));
		assert.equal(game.gravity(), 20);

		const undo = /To undo all of it: (.*)/.exec(game.pull([]).output);
		assert.equal(undo, null, "a refused pull has nothing to undo");
		game.commit("gate");
		game.edit("1", [
			{ at: "Workspace", set: { Gravity: 60 } },
			{ at: "Workspace", add: "Wall" },
		]);
		const both = game.pull([]);
		assert.equal(both.status, 1);
		assert.match(both.output, /both changed tree\.\$properties\.Gravity/);
		assert.equal(game.gravity(), 20);
		assert.ok(game.has("Wall"), "the rest is there");

		const command = /To undo all of it: (.*)/.exec(both.output)?.[1] ?? "";
		game.must("sh", ["-c", command]);
		assert.equal(game.must("git", ["status", "--porcelain"]), "");
		assert.match(game.pull([]).output, /both changed tree/, "after an undo, the place's edits are still to come");
		game.commit("not resolved");
		assert.match(game.pull([]).output, /aren't resolved[\s\S]*world\/workspace\.project\.json/);
		fs.rmSync(game.file(".rbxmerge"), { recursive: true });
		assert.equal(game.pull([]).status, 0, "what was resolved stays resolved");
		assert.equal(game.gravity(), 20);
	} finally {
		game.done();
	}
});

test("a pull with --base merges from that commit, and one that can't go ahead changes nothing", { skip }, () => {
	const game = gameWithMap();
	try {
		game.publish("1");
		game.commit("published");
		game.must("lune", ["run", "edit", "1.rbxl", "new.rbxl", JSON.stringify([{ at: "Workspace", add: "Newer" }])]);
		const undone = game.pull(["new.rbxl"]);
		assert.equal(undone.status, 0, "a file works too");
		game.must("sh", ["-c", /To undo all of it: (.*)/.exec(undone.output)?.[1] ?? "false"]);
		assert.equal(game.must("git", ["status", "--porcelain"]), "");
		assert.equal(game.pull(["new.rbxl"]).status, 0);
		game.commit("newer");
		game.edit("1", [
			{ at: "Workspace.SpawnLocation", delete: true },
			{ at: "Workspace", add: "Town" },
		]);

		const old = { PLACE_TIME: "2020-01-01T00:00:00Z" };
		assert.match(game.pull(["1"], old).output, /last changed on 2020-01-01[\s\S]*newer/);
		game.must("git", ["add", "-A"]);
		game.must("git", ["reset", "-q", "--hard"]);

		const merged = game.pull(["1", "--base", "HEAD~1"], old);
		assert.equal(merged.status, 0, merged.output);
		assert.doesNotMatch(merged.output, /last changed on/);
		assert.ok(game.has("Town") && game.has("Newer"));
		assert.equal(game.has("SpawnLocation"), false);
		game.commit("merged");

		game.edit("1", [
			{ at: "StarterGui", add: "Shop", class: "ScreenGui" },
			{ at: "StarterGui", add: "shop", class: "ScreenGui" },
		]);
		const twins = game.pull([]);
		assert.equal(twins.status, 1);
		assert.match(twins.output, /StarterGui\.Shop and shop \(2 of them\)/);
		assert.match(game.pull(["1", "--base", "nowhere"]).output, /There is no commit nowhere here/);
		assert.equal(game.must("git", ["status", "--porcelain"]), "");

		const record = game.file(".baseplate/pulls/1/files");
		const kept = fs.readFileSync(record, "utf8");
		fs.writeFileSync(record, kept.replace(/^\.\r?\n/, "projects/lobby\n"));
		game.commit("another of the game's places");
		assert.match(game.pull(["1"]).output, /was pulled into projects\/lobby before/);
		assert.match(game.pull(["1", "--forget"]).output, /Forgot place 1/);
		game.commit("forgot");
		assert.match(game.pull([]).output, /No place was pulled yet/);
	} finally {
		game.done();
	}
});

test("repeated names directly in a service go into a Folder, which later pulls of that place keep to", { skip }, () => {
	const game = gameWithMap();
	const parts = (from: number, count: number) =>
		Array.from({ length: count }, (_, index): Edit => ({ at: "Workspace", add: "Part", z: 50 * (from + index) }));
	const changed = () =>
		game
			.must("git", ["status", "--porcelain", "--untracked-files=all", "world"])
			.trim()
			.split("\n")
			.map((line) => line.trim())
			.sort();
	const pulled = (...args: string[]) => {
		const result = game.pull(args);
		assert.equal(result.status, 0, result.output);
		return result.output;
	};
	try {
		game.publish("1");
		game.publish("2");
		game.edit("1", [
			...parts(0, 30),
			{ at: "Workspace", add: "Terrain" },
			{ at: "Workspace", add: "Trees", class: "Folder" },
			{ at: "Workspace.Trees", add: "Oak" },
		]);
		game.edit("2", parts(100, 2));

		const first = pulled("1");
		assert.match(first, /Workspace\.PartGroup \(30 named Part\)/);
		assert.match(first, /Workspace\.TerrainGroup \(1 named Terrain\)/);
		game.commit("first");
		assert.match(pulled("2"), /Workspace\.PartGroup2 \(2 named Part\)/);
		assert.deepEqual(changed(), ["?? world/Workspace/PartGroup2.rbxm"]);
		game.commit("second");

		assert.match(pulled(), /same as in the last commit/);
		assert.equal(game.must("git", ["status", "--porcelain"]), "");
		assert.match(game.pull(["2.rbxl"]).output, /PartGroup3/, "a file doesn't replace the group of a place");
		game.must("git", ["add", "-A"]);
		game.must("git", ["reset", "-q", "--hard"]);
		game.edit("1", [...parts(30, 1), { at: "Workspace.Trees", add: "Oak", z: 50 }]);
		game.edit("2", parts(102, 1));
		pulled();
		assert.deepEqual(changed(), [
			"?? world/Workspace/Trees.rbxm",
			"D world/Workspace/Trees/Oak.rbxm",
			"D world/Workspace/Trees/init.meta.json",
			"M world/Workspace/PartGroup.rbxm",
			"M world/Workspace/PartGroup2.rbxm",
		]);

		game.pull(["1", "--forget"]);
		fs.rmSync(game.file("world/Workspace/PartGroup.rbxm"));
		game.commit("without the first");
		assert.match(pulled(), /PartGroup2 \(3 named Part\)/, "and keeps its name when another's is free");
	} finally {
		game.done();
	}
});

test("a place that gets a folder of its own later doesn't delete what the game has in it", { skip }, () => {
	const game = gameWithMap();
	const assets = "world/ReplicatedStorage/Assets";
	const pull = (from: string) => {
		const result = game.pull([from]);
		assert.equal(result.status, 0, result.output);
		game.commit(from);
	};
	try {
		game.publish("1");
		game.publish("2");
		game.edit("2", [{ at: "ReplicatedStorage.Assets", add: "Sword" }]);
		pull("2.rbxl");
		game.edit("1", [{ at: "ReplicatedStorage.Assets", delete: true }]);
		pull("1");
		game.edit("1", [
			{ at: "ReplicatedStorage", add: "Assets", class: "Folder" },
			{ at: "ReplicatedStorage.Assets", add: "Tree" },
		]);
		pull("1");
		assert.deepEqual(
			fs
				.readdirSync(game.file(assets))
				.filter((name) => name.endsWith(".rbxm"))
				.sort(),
			["Sword.rbxm", "Tree.rbxm"],
		);
	} finally {
		game.done();
	}
});

test("a first pull leaves a folder of files here that is one file there to choose", { skip }, () => {
	const game = gameWithMap();
	const trees: Edit = { at: "Workspace", add: "Trees", class: "Folder" };
	try {
		game.publish("1");
		game.publish("2");
		game.edit("1", [trees, { at: "Workspace.Trees", add: "Elm" }]);
		game.edit("2", [trees, { at: "Workspace.Trees", add: "Oak" }, { at: "Workspace.Trees", add: "Oak", z: 50 }]);
		assert.equal(game.pull(["1"]).status, 0);
		game.commit("elm");
		const pulled = game.pull(["2"]);
		assert.equal(pulled.status, 1);
		assert.match(pulled.output, /Workspace\/Trees\.rbxm: both changed this folder/);
		assert.equal(game.has("Trees"), false);
		assert.ok(fs.existsSync(game.file("world/Workspace/Trees/Elm.rbxm")));
	} finally {
		game.done();
	}
});

test("worldAt holds only the world of a commit, and is undefined where there was none", () => {
	const top = fs.mkdtempSync(path.join(os.tmpdir(), "world-at-"));
	const git = (...args: string[]) => {
		const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
			cwd: top,
			encoding: "utf8",
			env: gitEnv(),
		});
		assert.equal(result.status, 0, result.stderr);
		return result.stdout;
	};
	try {
		const world = path.join(top, "world");
		git("init", "-q");
		fs.writeFileSync(path.join(top, "code.luau"), "");
		git("add", "-A");
		git("commit", "-qm", "code");
		fs.mkdirSync(world);
		fs.writeFileSync(path.join(world, "a.txt"), "a");
		git("add", "-A");
		git("commit", "-qm", "map");
		assert.equal(git("ls-tree", "-r", "--name-only", worldAt("HEAD", [world]) as string), "world/a.txt\n");
		assert.equal(worldAt("HEAD~1", [world]), undefined);
		assert.equal(git("status", "--porcelain"), "", "the repository's own index stays as it was");
	} finally {
		fs.rmSync(top, { recursive: true, force: true });
	}
});
