import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const WORLD = path.join(import.meta.dirname, "../../../world");
const skip = fs.existsSync(WORLD) ? false : "each place has its own world";

const SETTINGS = {
	"HttpService.HttpEnabled": "true",
	"Lighting.Brightness": "4",
	"Players.CharacterAutoLoads": "false",
	"Players.RespawnTime": "9",
	"SoundService.DistanceFactor": "2",
	"StarterPlayer.CharacterWalkSpeed": "22",
	"TextChatService.BubbleChatConfiguration.MaxBubbles": "5",
	"TextChatService.ChatWindowConfiguration.HeightScale": "0.5",
	"Workspace.Gravity": "100",
};

const WORDS = [{ key: "hi", source: "Hi", values: { nl: "Hoi" } }];

const EDIT = `
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")
local game = roblox.deserializePlace(fs.readFile(process.args[1]))
local out = process.args[2]
local settings = serde.decode("json", process.env.SETTINGS)
local read = {}
for name, text in settings do
	local parts = string.split(name, ".")
	local at = game:GetService(parts[1])
	for index = 2, #parts - 1 do
		at = at:FindFirstChild(parts[index])
	end
	local property = parts[#parts]
	if out == "read" then
		read[name] = tostring(at[property])
	else
		at[property] = if text == "true" then true elseif text == "false" then false else tonumber(text)
	end
end
local localization = game:GetService("LocalizationService")
if out == "read" then
	read.words = serde.decode("json", localization:FindFirstChild("Words").Contents)
	print(serde.encode("json", read))
else
	local words = roblox.Instance.new("LocalizationTable")
	words.Name = "Words"
	words.Contents = process.env.WORDS
	words.Parent = localization
	fs.writeFile(out, roblox.serializePlace(game))
end
`;

test("a setting changed in Studio is in the place rebuilt from world/, for every service that has them", {
	skip,
}, () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-round-trip-"));
	const run = (command: string, args: string[]) => {
		const result = spawnSync(command, args, {
			cwd: dir,
			encoding: "utf8",
			env: { ...process.env, SETTINGS: JSON.stringify(SETTINGS), WORDS: JSON.stringify(WORDS) },
		});
		assert.equal(result.status, 0, `${command} ${args.join(" ")}: ${result.error?.message ?? result.stderr}`);
		return result.stdout;
	};
	const project = "world/default.project.json";
	try {
		fs.cpSync(WORLD, path.join(dir, "world"), { recursive: true });
		fs.writeFileSync(path.join(dir, "edit.luau"), EDIT);
		run("rojo", ["build", project, "--output", "built.rbxl"]);
		run("lune", ["run", "edit", "built.rbxl", "saved.rbxl"]);
		run("rojo", ["syncback", project, "--input", "saved.rbxl", "--non-interactive"]);
		run("rojo", ["build", project, "--output", "rebuilt.rbxl"]);
		assert.deepEqual(JSON.parse(run("lune", ["run", "edit", "rebuilt.rbxl", "read"])), { ...SETTINGS, words: WORDS });
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
