import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gitEnv, worldAt } from "./world-merge.ts";
import { downloadPlace, type Fetch, olderPlace, parsePullArgs, placeChanged } from "./world-pull.ts";

const WORLD = path.join(import.meta.dirname, "../../../world");
const skip = fs.existsSync(WORLD) ? false : "each place has its own world";
const SCRIPT = path.join(import.meta.dirname, "world-pull.ts");

test("parsePullArgs takes a place's ID or a file, and a version only of an ID", () => {
	assert.deepEqual(parsePullArgs(["123"]), { from: "123", version: undefined, base: "HEAD" });
	assert.deepEqual(parsePullArgs(["123", "--version", "7", "--base", "v1.2.0"]), {
		from: "123",
		version: "7",
		base: "v1.2.0",
	});
	assert.throws(() => parsePullArgs([]), /Give one place/);
	assert.throws(() => parsePullArgs(["map.rbxl", "--version", "7"]), /goes with a place's ID/);
	assert.throws(() => parsePullArgs(["123", "--version", "new"]), /takes the number of a version/);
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
local game = roblox.deserializePlace(fs.readFile(process.args[1]))
local function add(parent, class, name)
	local instance = roblox.Instance.new(class)
	instance.Name = name
	if class == "Part" then
		instance.Anchored = true
		instance.CFrame = roblox.CFrame.new(0, 100 * #name, 0)
	end
	if name == "Kept" then
		instance:SetAttribute("Endless", math.huge)
	end
	instance.Parent = parent
end
add(game:GetService("Workspace"), "Part", "FromRoblox")
add(game:GetService("ServerStorage"), "Folder", "Kept")
add(game:GetService("Workspace").Gone.Parent, "Part", process.args[3] or "Other")
game:GetService("Workspace").Gone:Destroy()
add(game:GetService("ReplicatedStorage"), "Folder", "Loose")
fs.writeFile(process.args[2], roblox.serializePlace(game))
`;

const part = (name: string) =>
	`${JSON.stringify({ className: "Part", properties: { Anchored: true, Position: [0, name.length * 100, 0] } })}\n`;

test("a pulled place replaces the last commit's map, or with --base merges with what changed since", { skip }, () => {
	const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "world-pull-")));
	const run = (command: string, args: string[]) => {
		const result = spawnSync(command, args, { cwd: top, encoding: "utf8", env: gitEnv({ ROOT: top }) });
		return { status: result.status, output: `${result.stdout}${result.stderr}${result.error?.message ?? ""}` };
	};
	const must = (command: string, args: string[]) => {
		const result = run(command, args);
		assert.equal(result.status, 0, `${command} ${args.join(" ")}: ${result.output}`);
		return result.output;
	};
	const commit = (message: string) => {
		must("git", ["add", "-A"]);
		must("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", message]);
	};
	const workspace = (name: string) => path.join(top, "world", "Workspace", name);
	const pull = (...args: string[]) => run(process.execPath, [SCRIPT, "place.rbxl", ...args]);
	try {
		fs.cpSync(WORLD, path.join(top, "world"), { recursive: true });
		fs.copyFileSync(path.join(WORLD, "default.project.json"), path.join(top, "game.project.json"));
		const game = JSON.parse(fs.readFileSync(path.join(top, "game.project.json"), "utf8"));
		const mapped = JSON.parse(JSON.stringify(game.tree).replaceAll(/"\$path":"/g, '"$path":"world/')) as Record<
			string,
			unknown
		>;
		fs.writeFileSync(path.join(top, "game.project.json"), JSON.stringify({ name: "g", tree: mapped }));
		fs.writeFileSync(
			path.join(top, "rbx-forge.config.ts"),
			`export default {
	projectType: "luau",
	rojoProjectPath: "world/default.project.json",
	syncback: { inputPath: "build/world.rbxl", projectPath: "world/default.project.json" },
};\n`,
		);
		fs.writeFileSync(path.join(top, ".gitignore"), ".forge\n.rbxmerge\n*.rbxl\nedit.luau\n");
		fs.writeFileSync(path.join(top, "edit.luau"), EDIT);
		fs.writeFileSync(workspace("Gone.model.json"), part("Gone"));
		must("git", ["init", "-q"]);
		commit("published");
		must("rojo", ["build", "world/default.project.json", "--output", "published.rbxl"]);

		fs.copyFileSync(path.join(top, "published.rbxl"), path.join(top, "place.rbxl"));
		const unchanged = pull();
		assert.equal(unchanged.status, 0, unchanged.output);
		assert.match(unchanged.output, /world\/ is the same as in the last commit/);

		fs.writeFileSync(workspace("Newer.model.json"), part("Newer"));
		assert.match(pull().output, /aren't committed:[\s\S]*Newer/);
		commit("newer");
		must("lune", ["run", "edit", "published.rbxl", "place.rbxl"]);

		const merged = pull("--base", "HEAD~1");
		assert.equal(merged.status, 0, merged.output);
		assert.match(merged.output, /ReplicatedStorage\.Loose \(Folder\)/);
		assert.match(merged.output, /ServerStorage\.Kept's attribute Endless is missing, not inf/);
		assert.ok(fs.readdirSync(path.dirname(workspace("x"))).some((file) => file.startsWith("FromRoblox.")));
		assert.equal(fs.existsSync(workspace("Gone.model.json")), false);
		assert.ok(fs.existsSync(workspace("Newer.model.json")), "what the branch added since stays");

		must("git", ["checkout", "-q", "."]);
		must("git", ["clean", "-fdq"]);
		const replaced = pull();
		assert.equal(replaced.status, 0, replaced.output);
		assert.equal(fs.existsSync(workspace("Newer.model.json")), false, "without a base, the place's map is the map");

		must("git", ["checkout", "-q", "."]);
		must("git", ["clean", "-fdq"]);
		must("lune", ["run", "edit", "published.rbxl", "place.rbxl", "fromroblox"]);
		const twice = pull();
		assert.equal(twice.status, 1);
		assert.match(twice.output, /Workspace\.FromRoblox and fromroblox \(2 of them\)/);
		assert.equal(must("git", ["status", "--porcelain"]), "", "a refused pull leaves world/ as it was");
		assert.match(pull("--base", "nowhere").output, /There is no commit nowhere here/);
	} finally {
		fs.rmSync(top, { recursive: true, force: true });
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
