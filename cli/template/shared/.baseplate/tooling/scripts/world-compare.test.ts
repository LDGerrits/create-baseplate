import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const WORLD = path.join(import.meta.dirname, "../../../world");
const skip = fs.existsSync(WORLD) ? false : "each place has its own world";

const EDIT = `
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local game = roblox.deserializePlace(fs.readFile(process.args[1]))
local town = roblox.Instance.new("Model")
town.Name = "Town"
for index = 1, 2 do
	local wall = roblox.Instance.new("Part")
	wall.Name = "Wall"
	wall.Position = roblox.Vector3.new(index / 3, 5, 0)
	wall.Color = roblox.Color3.fromRGB(10 * index, 20, 30)
	wall:SetAttribute("Health", index)
	wall:AddTag("Wall")
	wall.Parent = town
end
town.Parent = game:GetService("Workspace")
game:GetService("Lighting").Brightness = 4.3
fs.writeFile(process.args[2], roblox.serializePlace(game))
`;

test("it says nothing of a place world/ holds whole, and names what an older build lacks", { skip }, () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-compare-"));
	const run = (command: string, args: string[]) => {
		const result = spawnSync(command, args, { cwd: dir, encoding: "utf8" });
		assert.equal(result.status, 0, `${command} ${args.join(" ")}: ${result.error?.message ?? result.stderr}`);
		return result.stdout;
	};
	const project = "world/default.project.json";
	const compare = (built: string) =>
		run("lune", ["run", path.join(import.meta.dirname, "world-compare"), "saved.rbxl", built, "map.json", project])
			.split("\n")
			.filter((line) => line !== "")
			.sort();
	try {
		fs.cpSync(WORLD, path.join(dir, "world"), { recursive: true });
		fs.writeFileSync(path.join(dir, "edit.luau"), EDIT);
		fs.writeFileSync(path.join(dir, "map.json"), JSON.stringify({ Workspace: "world", Lighting: "world" }));
		run("rojo", ["build", project, "--output", "older.rbxl"]);
		run("lune", ["run", "edit", "older.rbxl", "saved.rbxl"]);
		run("rojo", ["syncback", project, "--input", "saved.rbxl", "--non-interactive"]);
		run("rojo", ["build", project, "--output", "rebuilt.rbxl"]);
		assert.deepEqual(compare("rebuilt.rbxl"), []);

		const lines = compare("older.rbxl");
		assert.equal(lines.length, 2, lines.join("\n"));
		assert.match(lines[0] ?? "", /^changed\tLighting\.Brightness\t4\.3\d*\t/);
		assert.equal(lines[1], "lost\tWorkspace.Town\tModel\t2");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
