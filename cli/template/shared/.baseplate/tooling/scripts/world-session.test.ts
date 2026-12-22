import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gitEnv } from "./world-merge.ts";
import { worldPlace } from "./world-place.ts";
import {
	compiledMounts,
	duplicateMessage,
	hashDirectory,
	hashWorlds,
	lostMessage,
	ownersOf,
	settingsMessage,
	staleness,
	unmappedMessage,
} from "./world-session.ts";

const SCRIPT = path.join(import.meta.dirname, "world-session.ts");

const GAME = {
	tree: {
		$className: "DataModel",
		ReplicatedStorage: {
			Packages: { $path: { optional: "Packages" } },
			Assets: { $path: "world/ReplicatedStorage/Assets" },
		},
		ServerScriptService: { $path: "src/app/server" },
		Workspace: { $path: "world/workspace.project.json" },
		StarterPlayer: { $path: "world/StarterPlayer", StarterPlayerScripts: { $path: "src/app/client" } },
	},
};

test("ownersOf says who owns each node: a path into world/, any other path, or the children a node names", () => {
	assert.deepEqual(ownersOf(GAME.tree), {
		ReplicatedStorage: { Packages: "code", Assets: "world" },
		ServerScriptService: "code",
		Workspace: "world",
		StarterPlayer: { StarterPlayerScripts: "code", $rest: "world" },
	});
});

test("ownersOf gives a world folder the code is mounted in the rest of its children, and the code's folder only what it holds", () => {
	const entries = (folder: string) => (folder === "out/client" ? ["Main", "features"] : []);
	assert.deepEqual(
		ownersOf(
			{
				StarterPlayer: {
					$path: "world/StarterPlayer",
					$properties: { CameraMaxZoomDistance: 128 },
					StarterPlayerScripts: {
						$className: "StarterPlayerScripts",
						$path: { optional: "out/client" },
						$ignoreUnknownInstances: true,
					},
				},
			},
			entries,
		),
		{ StarterPlayer: { StarterPlayerScripts: { Main: "code", features: "code" }, $rest: "world" } },
	);
	assert.deepEqual(
		ownersOf({
			StarterPlayer: {
				$path: "world/StarterPlayer",
				StarterPlayerScripts: { $className: "StarterPlayerScripts", app: { $path: { optional: "out/app/client" } } },
			},
		}),
		{ StarterPlayer: { StarterPlayerScripts: { app: "code" }, $rest: "world" } },
	);
	// A world folder the code isn't in, and one that only names a class in the world's file, which syncback ignores.
	assert.deepEqual(ownersOf({ StarterPlayer: { $path: "world/StarterPlayer", $properties: {} } }), {
		StarterPlayer: "world",
	});
	assert.deepEqual(
		ownersOf({
			StarterPlayer: { $path: "world/StarterPlayer", StarterPlayerScripts: { $className: "StarterPlayerScripts" } },
		}),
		{ StarterPlayer: { StarterPlayerScripts: {}, $rest: "world" } },
	);
});

test("compiledMounts lists the folders the code is mounted from with $ignoreUnknownInstances, not the world's", () => {
	assert.deepEqual(
		compiledMounts({
			ServerScriptService: { $path: { optional: "out/server" }, $ignoreUnknownInstances: true },
			StarterPlayer: {
				$path: "world/StarterPlayer",
				StarterPlayerScripts: { $path: { optional: "out/client" }, $ignoreUnknownInstances: true },
			},
			ReplicatedStorage: { shared: { $path: { optional: "out/shared" } } },
			Lighting: { $path: "world/Lighting", $ignoreUnknownInstances: true },
		}),
		["out/server", "out/client"],
	);
});

test("ownersOf counts the shared world's paths as the world's", () => {
	assert.deepEqual(
		ownersOf({
			ReplicatedStorage: { $path: "../common/world/ReplicatedStorage", Packages: { $path: "Packages" } },
			ServerStorage: { $path: "./world/ServerStorage" },
			Lighting: { $path: "../common/worldly" },
		}),
		{ ReplicatedStorage: { Packages: "code", $rest: "world" }, ServerStorage: "world", Lighting: "code" },
	);
});

test("ownersOf gives a folder mounted with $ignoreUnknownInstances only what it holds, so a script kept in Studio is not the code's", () => {
	const entries = (folder: string) => (folder === "src/server" ? ["Main", "features"] : []);
	assert.deepEqual(
		ownersOf(
			{
				ServerScriptService: {
					$path: { optional: "src/server" },
					$ignoreUnknownInstances: true,
					ServerPackages: { $path: { optional: "ServerPackages" } },
				},
				ReplicatedStorage: { Shared: { $path: { optional: "src/shared" } } },
				Lighting: { $path: "src/lighting", $ignoreUnknownInstances: true },
			},
			entries,
		),
		{
			ServerScriptService: { Main: "code", features: "code", ServerPackages: "code" },
			ReplicatedStorage: { Shared: "code" },
			Lighting: {},
		},
	);
});

test("hashWorlds is one hash that changes with any of the worlds", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-hash-"));
	try {
		const [place, shared] = [path.join(dir, "place"), path.join(dir, "shared")];
		fs.mkdirSync(place);
		fs.mkdirSync(shared);
		fs.writeFileSync(path.join(place, "a"), "1");
		fs.writeFileSync(path.join(shared, "b"), "2");
		assert.equal(hashWorlds([place]), hashDirectory(place));
		const both = hashWorlds([place, shared]);
		fs.writeFileSync(path.join(shared, "b"), "3");
		assert.notEqual(hashWorlds([place, shared]), both);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("hashDirectory changes with a file's content and name, and not between two reads", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-hash-"));
	try {
		fs.mkdirSync(path.join(dir, "a"));
		fs.writeFileSync(path.join(dir, "a", "one"), "1");
		fs.writeFileSync(path.join(dir, "two"), "2");
		const first = hashDirectory(dir);
		assert.equal(first, hashDirectory(dir));
		fs.writeFileSync(path.join(dir, "two"), "3");
		const edited = hashDirectory(dir);
		assert.notEqual(edited, first);
		fs.renameSync(path.join(dir, "two"), path.join(dir, "three"));
		assert.notEqual(hashDirectory(dir), edited);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("staleness refuses a place nothing built, merges a changed world/ when there is a base, and refuses it without one", () => {
	assert.match(staleness({}, "x") ?? "", /wasn't built by a forge session/);
	assert.match(staleness({ world: "a" }, "b") ?? "", /world\/ changed since Studio's place was built/);
	assert.equal(staleness({ world: "a", base: "tree" }, "b"), "merge");
	assert.equal(staleness({ world: "a" }, "a"), undefined);
});

test("unmappedMessage names what would be dropped and how to keep it, and caps the list", () => {
	const lines = Array.from({ length: 7 }, (_, index) => `ServerStorage.Item${index}\tModel\t${index}`);
	const message = unmappedMessage(lines);
	assert.match(message, /ServerStorage\.Item0 \(Model\)\n/);
	assert.match(message, /ServerStorage\.Item4 \(Model, 4 inside\)\n/);
	assert.match(message, /and 2 more/);
	assert.doesNotMatch(message, /Item5/);
	assert.match(message, /Move it under a mapped folder/);
	assert.doesNotMatch(message, /common/);
	assert.match(
		unmappedMessage(lines, true),
		/world\/default\.project\.json \(or \.\.\/common\/world\/default\.project\.json/,
	);
});

const MAKE_PLACE = `
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local game = roblox.Instance.new("DataModel")
local function put(at, class, name)
	local instance = roblox.Instance.new(class)
	instance.Name = name
	local parent = game
	for part in string.gmatch(at, "[^.]+") do
		parent = parent:FindFirstChild(part) or parent:GetService(part)
	end
	instance.Parent = parent
end
-- What Roblox gives StarterPlayer, and the world's StarterCharacterScripts with a script in it.
local starter = game:GetService("StarterPlayer")
for _, class in { "StarterPlayerScripts", "StarterCharacterScripts" } do
	local folder = roblox.Instance.new(class)
	folder.Parent = starter
end
put("StarterPlayer.StarterPlayerScripts", "LocalScript", "Main")
put("StarterPlayer.StarterCharacterScripts", "Script", "Animate")
put("ReplicatedStorage", "Folder", "Packages")
put("ReplicatedStorage", "Folder", "Assets")
put("ServerScriptService", "Script", "Main")
if process.env.KEPT ~= nil then
	put("ServerScriptService", "Script", "KeptInStudio")
end
if process.env.KEPT_CLIENT ~= nil then
	put("StarterPlayer.StarterPlayerScripts", "LocalScript", "KeptInStudio")
end
if process.env.STRAY ~= nil then
	put("ReplicatedStorage", "Folder", "Stray")
	put("SoundService", "Sound", "Theme")
end
if process.env.TWINS ~= nil then
	put("ReplicatedStorage.Assets", "Folder", "Rock")
	put("ReplicatedStorage.Assets", "Folder", "rock")
end
if process.env.SETTING ~= nil then
	(game:GetService("Players") :: any).RespawnTime = 9;
	(game:GetService("Workspace") :: any).Gravity = 100
end
fs.writeFile(process.env.PLACE, roblox.serializePlace(game))
`;

function session(dir: string, command: string, env: Record<string, string> = {}) {
	const result = spawnSync(process.execPath, [SCRIPT, command], {
		cwd: dir,
		encoding: "utf8",
		env: { ...process.env, ...env },
	});
	return { status: result.status, output: result.stdout + result.stderr };
}

function makeGame() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-session-"));
	fs.mkdirSync(path.join(dir, "world"));
	fs.mkdirSync(path.join(dir, "build"));
	fs.writeFileSync(path.join(dir, "world", "a.rbxm"), "a");
	fs.writeFileSync(path.join(dir, "game.project.json"), JSON.stringify(GAME));
	return dir;
}

const places = new Map<string, Buffer>();

/** Writes the place with what `holds` names in it, which Lune makes once. */
function savePlace(dir: string, holds: Record<string, string> = {}) {
	const file = path.join(dir, worldPlace(dir));
	const key = Object.keys(holds).join();
	const made = places.get(key);
	if (made !== undefined) return fs.writeFileSync(file, made);
	fs.writeFileSync(path.join(dir, "make.luau"), MAKE_PLACE);
	const lune = spawnSync("lune", ["run", "make"], {
		cwd: dir,
		encoding: "utf8",
		env: { ...process.env, PLACE: worldPlace(dir), ...holds },
	});
	assert.equal(lune.status, 0, lune.stderr);
	places.set(key, fs.readFileSync(file));
}

function build(dir: string) {
	assert.equal(session(dir, "open").status, 0);
	savePlace(dir);
	assert.equal(session(dir, "built").status, 0);
}

/** A game whose place a session built, without running the session. */
function builtGame(holds: Record<string, string> = {}, dir = makeGame()) {
	savePlace(dir, holds);
	const place = fs.statSync(path.join(dir, worldPlace(dir))).mtimeMs;
	fs.mkdirSync(path.join(dir, ".forge"));
	fs.writeFileSync(
		path.join(dir, ".forge", "world-stamp.json"),
		JSON.stringify({ world: hashDirectory(path.join(dir, "world")), place }),
	);
	return dir;
}

test("a session builds the place, syncs it, and refuses a syncback once world/ moved", () => {
	const dir = makeGame();
	try {
		build(dir);
		assert.equal(session(dir, "before-syncback").status, 0, "a place with only mapped content may sync");
		assert.equal(session(dir, "synced", { BASEPLATE_NO_WORLD_SCAN: "1" }).status, 0);

		fs.writeFileSync(path.join(dir, "world", "b.rbxm"), "pulled");
		const refused = session(dir, "before-syncback");
		assert.equal(refused.status, 1);
		assert.match(refused.output, /world\/ changed since Studio's place was built/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("in a repository, a build records the world's tree, and a moved world/ is merged, not refused", () => {
	const dir = makeGame();
	try {
		assert.equal(spawnSync("git", ["init", "-q"], { cwd: dir, env: gitEnv() }).status, 0);
		build(dir);
		const stamp = JSON.parse(fs.readFileSync(path.join(dir, ".forge", "world-stamp.json"), "utf8"));
		assert.match(stamp.base, /^[0-9a-f]{40}$/);
		assert.equal(
			spawnSync("git", ["cat-file", "-t", stamp.base], { cwd: dir, encoding: "utf8", env: gitEnv() }).stdout.trim(),
			"tree",
		);

		fs.writeFileSync(path.join(dir, "world", "b.rbxm"), "pulled");
		const stopped = session(dir, "before-syncback", { PATH: path.join(dir, "no-forge"), BASEPLATE_NO_WORLD_SCAN: "1" });
		assert.equal(stopped.status, 1);
		assert.match(stopped.output, /Couldn't merge Studio's edits into world\/: Couldn't read forge's config/);
		assert.doesNotMatch(stopped.output, /would undo those changes/);
		assert.equal(fs.readFileSync(path.join(dir, "world", "b.rbxm"), "utf8"), "pulled");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("in a multi-place game, a build records both worlds, and a change to the shared one is noticed", () => {
	const top = fs.mkdtempSync(path.join(os.tmpdir(), "world-session-"));
	try {
		assert.equal(spawnSync("git", ["init", "-q"], { cwd: top, env: gitEnv() }).status, 0);
		const dir = path.join(top, "projects", "lobby");
		const shared = path.join(top, "projects", "common", "world");
		fs.mkdirSync(path.join(dir, "world"), { recursive: true });
		fs.mkdirSync(path.join(dir, "build"));
		fs.mkdirSync(shared, { recursive: true });
		fs.writeFileSync(path.join(dir, "world", "a.rbxm"), "a");
		fs.writeFileSync(path.join(shared, "default.project.json"), "{}");
		fs.writeFileSync(path.join(shared, "s.rbxm"), "s");
		fs.writeFileSync(path.join(dir, "game.project.json"), JSON.stringify(GAME));
		build(dir);
		const stamp = JSON.parse(fs.readFileSync(path.join(dir, ".forge", "world-stamp.json"), "utf8"));
		const tree = (args: string[]) =>
			spawnSync("git", args, { cwd: top, encoding: "utf8", env: gitEnv() }).stdout.trim();
		assert.match(tree(["ls-tree", "-r", "--name-only", stamp.base]), /projects\/common\/world\/s\.rbxm/);
		assert.equal(session(dir, "before-syncback").status, 0, "nothing changed since the build");

		fs.writeFileSync(path.join(shared, "s.rbxm"), "pulled");
		const stopped = session(dir, "before-syncback", { PATH: path.join(dir, "no-forge"), BASEPLATE_NO_WORLD_SCAN: "1" });
		assert.equal(stopped.status, 1);
		assert.match(stopped.output, /Couldn't merge Studio's edits into world\/: Couldn't read forge's config/);
	} finally {
		fs.rmSync(top, { recursive: true, force: true });
	}
});

test("a syncback refuses a place no session built", () => {
	const dir = makeGame();
	try {
		fs.writeFileSync(path.join(dir, worldPlace(dir)), "");
		const refused = session(dir, "before-syncback");
		assert.equal(refused.status, 1);
		assert.match(refused.output, /wasn't built by a forge session/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a syncback refuses content nothing maps, in a mapped service's folders and in a service with no mapping", () => {
	const dir = builtGame({ STRAY: "1" });
	try {
		const refused = session(dir, "before-syncback");
		assert.equal(refused.status, 1);
		assert.match(refused.output, /ReplicatedStorage\.Stray \(Folder\)/);
		assert.match(refused.output, /SoundService\.Theme \(Sound\)/);
		assert.doesNotMatch(refused.output, /Packages \(|Assets \(|Main \(/);
		assert.equal(session(dir, "before-syncback", { BASEPLATE_NO_WORLD_SCAN: "1" }).status, 0);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a syncback refuses names that differ only in capitals, which are one file", () => {
	const dir = builtGame({ TWINS: "1" });
	try {
		const refused = session(dir, "before-syncback");
		assert.equal(refused.status, 1);
		assert.match(refused.output, /ReplicatedStorage\.Assets\.Rock and rock \(2 of them\)/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a sync says once which settings of a service nothing maps it leaves out, and still syncs", () => {
	const dir = builtGame({ SETTING: "1" });
	try {
		const scanned = session(dir, "before-syncback");
		assert.equal(scanned.status, 0, scanned.output);
		assert.match(scanned.output, /Players\.RespawnTime = 9\n/);
		assert.doesNotMatch(scanned.output, /Gravity|UniqueId/);
		assert.equal(session(dir, "synced", { BASEPLATE_NO_WORLD_SCAN: "1" }).status, 0);
		assert.equal(session(dir, "report").output, scanned.output);
		assert.equal(session(dir, "report").output, "");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("settingsMessage gives the line that maps each service", () => {
	const message = settingsMessage([
		"setting\tPlayers.CharacterAutoLoads\tfalse",
		"setting\tPlayers.RespawnTime\t9",
		"setting\tHttpService.HttpEnabled\ttrue",
	]);
	assert.match(message, / {2}Players\.CharacterAutoLoads = false\n {2}Players\.RespawnTime = 9\n/);
	assert.match(
		message,
		/add "Players": \{ "\$className": "Players" \} and "HttpService": \{ "\$className": "HttpService" \} to/,
	);
});

test("a syncback refuses a script kept in Studio under a service the code's folder is mounted on, as in a Rojo-layout game", () => {
	const dir = builtGame({ KEPT: "1" });
	try {
		const tree = {
			...GAME.tree,
			ServerScriptService: { $path: { optional: "src/server" }, $ignoreUnknownInstances: true },
		};
		fs.writeFileSync(path.join(dir, "game.project.json"), JSON.stringify({ tree }));
		fs.mkdirSync(path.join(dir, "src", "server"), { recursive: true });
		fs.writeFileSync(path.join(dir, "src", "server", "Main.server.luau"), "");
		const refused = session(dir, "before-syncback");
		assert.equal(refused.status, 1);
		assert.match(refused.output, /ServerScriptService\.KeptInStudio \(Script\)/);
		assert.doesNotMatch(refused.output, /Main \(/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

function makeRojoGame() {
	const dir = makeGame();
	const tree = {
		...GAME.tree,
		ServerScriptService: { $path: { optional: "out/server" }, $ignoreUnknownInstances: true },
		StarterPlayer: {
			$className: "StarterPlayer",
			$path: "world/StarterPlayer",
			StarterPlayerScripts: {
				$className: "StarterPlayerScripts",
				$path: { optional: "out/client" },
				$ignoreUnknownInstances: true,
			},
		},
	};
	fs.writeFileSync(path.join(dir, "game.project.json"), JSON.stringify({ tree }));
	for (const [folder, file] of [
		["server", "Main.server.luau"],
		["client", "Main.client.luau"],
	] as const) {
		fs.mkdirSync(path.join(dir, "out", folder), { recursive: true });
		fs.writeFileSync(path.join(dir, "out", folder, file), "");
	}
	return dir;
}

test("a syncback refuses a script kept in Studio's StarterPlayerScripts, where the world maps StarterPlayer, and not what the code or the world holds", () => {
	const dir = builtGame({ KEPT_CLIENT: "1" }, makeRojoGame());
	try {
		const refused = session(dir, "before-syncback");
		assert.equal(refused.status, 1);
		assert.match(refused.output, /StarterPlayer\.StarterPlayerScripts\.KeptInStudio \(LocalScript\)/);
		assert.doesNotMatch(refused.output, /Main \(|Animate|StarterCharacterScripts/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a syncback may run when StarterPlayer holds only what the code and the world map", () => {
	const dir = builtGame({}, makeRojoGame());
	try {
		assert.equal(session(dir, "before-syncback").status, 0);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

function fakeCompiler(dir: string) {
	const bin = path.join(dir, "bin");
	fs.mkdirSync(bin);
	const compile = path.join(dir, "compile.js");
	fs.writeFileSync(
		compile,
		`const fs = require("node:fs");
fs.appendFileSync("compiled.log", process.argv.slice(2).join(" ") + "\\n");
for (const [folder, file] of [["server", "Main.server.luau"], ["client", "Main.client.luau"]]) {
	fs.mkdirSync("out/" + folder, { recursive: true });
	fs.writeFileSync("out/" + folder + "/" + file, "");
}
`,
	);
	fs.writeFileSync(path.join(bin, "mise"), `#!/bin/sh\nexec "${process.execPath}" "${compile}" "$@"\n`, {
		mode: 0o755,
	});
	fs.writeFileSync(path.join(bin, "mise.cmd"), `@"${process.execPath}" "${compile}" %*\r\n`);
	return { PATH: `${bin}${path.delimiter}${process.env.PATH}` };
}

test("a syncback compiles the code first when the folders it is mounted from aren't there, so what it makes is not reported", () => {
	const dir = builtGame({ KEPT_CLIENT: "1", KEPT: "1" }, makeRojoGame());
	try {
		fs.rmSync(path.join(dir, "out"), { recursive: true });
		const refused = session(dir, "before-syncback", fakeCompiler(dir));
		assert.equal(refused.status, 1);
		assert.equal(fs.readFileSync(path.join(dir, "compiled.log"), "utf8"), "run compile\n");
		assert.match(refused.output, /ServerScriptService\.KeptInStudio \(Script\)/);
		assert.match(refused.output, /StarterPlayerScripts\.KeptInStudio \(LocalScript\)/);
		assert.doesNotMatch(refused.output, /Main \(/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a syncback doesn't compile when the folders are there, and stops when the compile fails", () => {
	const dir = builtGame({}, makeRojoGame());
	try {
		const bin = fakeCompiler(dir);
		assert.equal(session(dir, "before-syncback", bin).status, 0);
		assert.equal(fs.existsSync(path.join(dir, "compiled.log")), false);

		fs.rmSync(path.join(dir, "out"), { recursive: true });
		fs.writeFileSync(path.join(dir, "compile.js"), 'console.error("error TS2322: nope"); process.exit(1);\n');
		const failed = session(dir, "before-syncback", bin);
		assert.equal(failed.status, 1);
		assert.match(failed.output, /Could not compile the code[\s\S]*TS2322/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("a rebuild waits for Studio's saved edits to be synced back, and stops when they can't be", () => {
	const dir = makeGame();
	try {
		build(dir);
		assert.equal(session(dir, "open").status, 0, "nothing was saved since the build");

		const later = new Date(Date.now() + 60_000);
		fs.utimesSync(path.join(dir, worldPlace(dir)), later, later);
		const stopped = session(dir, "open", { PATH: path.join(dir, "no-forge") });
		assert.equal(stopped.status, 1);
		assert.match(stopped.output, /Not rebuilding build\/.*\.world\.rbxl/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("after a merge, forge's syncback is undone, the session keeps its base, and the sync reports it once", () => {
	const dir = builtGame();
	try {
		const stampFile = path.join(dir, ".forge", "world-stamp.json");
		const before = JSON.parse(fs.readFileSync(stampFile, "utf8"));
		fs.mkdirSync(path.join(dir, ".forge", "world-merged", "0"), { recursive: true });
		fs.writeFileSync(path.join(dir, ".forge", "world-merged", "0", "a.rbxm"), "merged");
		fs.writeFileSync(path.join(dir, ".forge", "world-merged", "0", "b.rbxm"), "pulled");
		fs.writeFileSync(stampFile, JSON.stringify({ ...before, merging: true, report: "Merged a.rbxm" }));
		fs.writeFileSync(path.join(dir, "world", "a.rbxm"), "studio");

		assert.equal(session(dir, "after-syncback").status, 0);
		assert.equal(fs.readFileSync(path.join(dir, "world", "a.rbxm"), "utf8"), "merged");
		assert.equal(fs.readFileSync(path.join(dir, "world", "b.rbxm"), "utf8"), "pulled");
		assert.equal(fs.existsSync(path.join(dir, ".forge", "world-merged")), false);

		assert.equal(session(dir, "synced").status, 0);
		const after = JSON.parse(fs.readFileSync(stampFile, "utf8"));
		assert.equal(after.world, before.world, "Studio's place still lacks the pull, so the next sync merges again");
		assert.equal(after.merging, undefined);

		assert.match(session(dir, "report").output, /Merged a\.rbxm/);
		assert.equal(session(dir, "report").output, "");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("the place is named after the checkout, and the place in a multi-place game, so each worktree's Studio has its own name", () => {
	const top = fs.mkdtempSync(path.join(os.tmpdir(), "world place "));
	try {
		assert.equal(worldPlace(top), `build/${path.basename(top).replaceAll(" ", "-")}.world.rbxl`);
		fs.mkdirSync(path.join(top, ".git"));
		const lobby = path.join(top, "projects", "lobby");
		fs.mkdirSync(lobby, { recursive: true });
		assert.equal(worldPlace(lobby), `build/${path.basename(top).replaceAll(" ", "-")}-lobby.world.rbxl`);
	} finally {
		fs.rmSync(top, { recursive: true, force: true });
	}
});

test("a merged world a stopped sync left behind is put back before a rebuild, without deleting files added since", () => {
	const dir = builtGame();
	try {
		fs.mkdirSync(path.join(dir, ".forge", "world-merged", "0"), { recursive: true });
		fs.writeFileSync(path.join(dir, ".forge", "world-merged", "0", "a.rbxm"), "merged");
		fs.writeFileSync(path.join(dir, ".forge", "world-merged", "0", "pulled.rbxm"), "pulled");
		fs.writeFileSync(path.join(dir, "world", "a.rbxm"), "studio");
		fs.writeFileSync(path.join(dir, "world", "added.rbxm"), "added since");

		const opened = session(dir, "open");
		assert.equal(opened.status, 0, opened.output);
		assert.match(opened.output, /putting the merged world back/);
		assert.equal(fs.readFileSync(path.join(dir, "world", "a.rbxm"), "utf8"), "merged");
		assert.equal(fs.readFileSync(path.join(dir, "world", "pulled.rbxm"), "utf8"), "pulled");
		assert.equal(fs.readFileSync(path.join(dir, "world", "added.rbxm"), "utf8"), "added since");
		assert.equal(fs.existsSync(path.join(dir, ".forge", "world-merged")), false);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("in a multi-place game, a place's sync waits for another place's to finish, and takes over a lock left behind", () => {
	// macOS's temp folder is behind a symlink, and the lock records the resolved path.
	const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "world-session-")));
	try {
		const dir = path.join(top, "projects", "lobby");
		const shared = path.join(top, "projects", "common", "world");
		fs.mkdirSync(path.join(dir, "world"), { recursive: true });
		fs.mkdirSync(path.join(dir, "build"));
		fs.mkdirSync(shared, { recursive: true });
		fs.writeFileSync(path.join(dir, "world", "a.rbxm"), "a");
		fs.writeFileSync(path.join(shared, "default.project.json"), "{}");
		fs.writeFileSync(path.join(dir, "game.project.json"), JSON.stringify(GAME));
		build(dir);
		const lockFile = path.join(top, ".forge", "world-sync.lock");
		fs.mkdirSync(path.dirname(lockFile), { recursive: true });
		const arena = path.join(top, "projects", "arena");
		fs.writeFileSync(lockFile, JSON.stringify({ owner: arena, at: Date.now() }));
		const waited = session(dir, "before-syncback");
		assert.equal(waited.status, 1);
		assert.match(waited.output, /Another place \(arena\) is syncing the shared world/);

		fs.writeFileSync(lockFile, JSON.stringify({ owner: arena, at: Date.now() - 10 * 60_000 }));
		assert.equal(session(dir, "before-syncback").status, 0, "a lock left by a sync that died is taken over");
		assert.equal(JSON.parse(fs.readFileSync(lockFile, "utf8")).owner, dir);
		assert.equal(session(dir, "synced", { BASEPLATE_NO_WORLD_SCAN: "1" }).status, 0);
		assert.equal(fs.existsSync(lockFile), false, "the sync lets go of the lock when it's done");
	} finally {
		fs.rmSync(top, { recursive: true, force: true });
	}
});

test("a syncback that fires right after a session's build, before the build's hook ran, syncs instead of refusing", () => {
	const dir = makeGame();
	try {
		assert.equal(session(dir, "open").status, 0);
		const early = session(dir, "before-syncback");
		assert.equal(early.status, 1, "nothing is built yet");
		assert.match(early.output, /still being built/);
		savePlace(dir);
		const synced = session(dir, "before-syncback");
		assert.equal(synced.status, 0, synced.output);
		assert.match(fs.readFileSync(path.join(dir, ".forge", "world-stamp.json"), "utf8"), /"world":/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test("duplicateMessage names each repeated name and how to sync", () => {
	const message = duplicateMessage(["duplicate\tWorkspace.Tower\t2"]);
	assert.match(message, /Workspace\.Tower \(2 of them\)/);
	assert.match(message, /Rename or delete the extras in Studio/);
});

test("lostMessage names what a place built from world/ lacks, caps the list, and says nothing when all is there", () => {
	assert.equal(lostMessage([], "build/world.rbxl"), undefined);
	const message = lostMessage(
		[
			"lost\tWorkspace.Town\tModel\t2",
			"extra\tWorkspace.Old\tPart",
			"changed\tWorkspace.Hum's attribute Limit\tinf\tmissing",
		],
		"build/world.rbxl",
	);
	assert.match(message ?? "", /Workspace\.Town \(Model, 2 inside\) is missing/);
	assert.match(message ?? "", /Workspace\.Old \(Part\) is still there/);
	assert.match(message ?? "", /Hum's attribute Limit is missing, not inf/);
	assert.match(message ?? "", /build\/world\.rbxl/);
	const many = Array.from({ length: 14 }, (_, index) => `lost\tWorkspace.Part${index}\tPart\t0`);
	assert.match(lostMessage(many, "p") ?? "", /Part9 \(Part\) is missing\n {2}and 4 more/);
	assert.match(lostMessage(["unchecked\t500\t90000"], "p") ?? "", /properties of 500 of its 90000 instances/);
});
