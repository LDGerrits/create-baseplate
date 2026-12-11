// What `mise run play` can be told to do, one argument each.
export type Action =
	| { do: "wait"; seconds: number }
	| { do: "key"; key: string; seconds: number }
	| { do: "click"; target: string }
	| { do: "touch"; target: string }
	| { do: "type"; text: string }
	| { do: "shot"; name: string }
	| { do: "eval"; side: "server" | "client"; source: string };

export const ACTIONS = `  "wait 2"              let 2 seconds of the game pass
  "key W 1.5"           hold a key (an Enum.KeyCode name) for 1.5 seconds; "key Space" taps it
  "click Buy"           click the button or label named Buy, or showing the text Buy
  "click 480,270"       click a point on the screen
  "touch Coin"          put your character on a part or model in the Workspace, firing its Touched
  "type hello"          type into the focused text box
  "shot shop"           save a picture, as build/play/shop.png
  "server <code>"       run Luau on the server and print what it returns; it can wait
  "client <code>"       the same on the client`;

const seconds = (text: string) => {
	const value = Number(text);
	return Number.isFinite(value) && value >= 0 && value <= 600 ? value : undefined;
};

export function parseAction(argument: string): Action | string {
	const [verb = "", rest = ""] = /^\s*(\S+)\s*([\s\S]*?)\s*$/.exec(argument)?.slice(1) ?? [];
	const wrong = (why: string) => `"${argument}": ${why}`;
	switch (verb) {
		case "wait": {
			const time = seconds(rest);
			return rest === "" || time === undefined
				? wrong('say how many seconds, as in "wait 2"')
				: { do: "wait", seconds: time };
		}
		case "key": {
			const [key, held = "0.1", ...more] = rest.split(/\s+/);
			const time = seconds(held);
			return !key || time === undefined || more.length > 0
				? wrong('a key and how long to hold it, as in "key W 1.5"')
				: { do: "key", key, seconds: time };
		}
		case "click":
			return rest === "" ? wrong("name what to click") : { do: "click", target: rest };
		case "touch":
			return rest === "" ? wrong("name the part to touch") : { do: "touch", target: rest };
		case "type":
			return rest === "" ? wrong("say what to type") : { do: "type", text: rest };
		case "shot":
			return /^[\w-]*$/.test(rest)
				? { do: "shot", name: rest || "shot" }
				: wrong("a picture's name is letters, digits, - and _");
		case "server":
		case "client":
			return rest === "" ? wrong("give the Luau to run") : { do: "eval", side: verb, source: rest };
		default:
			return wrong(`not something play can do. It can:\n${ACTIONS}`);
	}
}

const luauString = (text: string) => `"${text.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\n")}"`;

/**
 * Luau that starts `source` in a thread of its own, so it can wait as a script can, and returns
 * whether it already finished. `source` begins the first line, so its errors name its own lines.
 */
export const startEval = (source: string) => `local run = function() ${source}
end
local box = { done = false }
shared.baseplatePlay = box
task.spawn(function()
	box.results = table.pack(pcall(run))
	box.done = true
end)
return box.done`;

export const EVAL_DONE = "return shared.baseplatePlay.done";

/** Luau returning whether the code succeeded, and what it returned or raised, written out. */
export const EVAL_RESULT = `
local function show(value, depth)
	if typeof(value) == "string" then return (string.gsub(string.format("%q", value), "\\\\\\n", "\\\\n")) end
	if typeof(value) == "Instance" then return value:GetFullName() end
	if type(value) ~= "table" then return tostring(value) end
	if depth > 3 then return "{ ... }" end
	local parts, position = {}, 1
	for key, item in value do
		if #parts == 50 then table.insert(parts, "...") break end
		local label = ""
		if key == position then
			position += 1
		else
			label = (if type(key) == "number" then "[" .. key .. "]" else tostring(key)) .. " = "
		end
		table.insert(parts, label .. show(item, depth + 1))
	end
	return if #parts == 0 then "{}" else "{ " .. table.concat(parts, ", ") .. " }"
end
local results = shared.baseplatePlay.results
if not results[1] then
	return false, if type(results[2]) == "string" then results[2] else show(results[2], 1)
end
local written = {}
for i = 2, results.n do table.insert(written, show(results[i], 1)) end
return true, table.concat(written, ", ")`;

/** Luau returning whether `key` names an Enum.KeyCode. */
export const isKey = (key: string) => `return (pcall(function() return Enum.KeyCode[${luauString(key)}] end))`;

/**
 * Server Luau that puts the player's character on `target`, returning the part's path, or nil and
 * why not. The server has to own the character for its Touched to fire offline: the engine doesn't
 * report the touches of a body the client moves.
 */
export const touchPart = (target: string) => `
local want = ${luauString(target)}
local found: Instance? = workspace
for _, name in string.split((string.gsub(want, "^[Ww]orkspace%.", "")), ".") do
	found = found and found:FindFirstChild(name)
end
found = found or workspace:FindFirstChild(want, true)
if found and found:IsA("Model") then found = found.PrimaryPart or found:FindFirstChildWhichIsA("BasePart", true) end
if not found or not found:IsA("BasePart") then return nil, "no part or model in the Workspace is " .. want end
local player = game:GetService("Players"):GetPlayers()[1]
local character = player and player.Character
local root = character and character:FindFirstChild("HumanoidRootPart")
if not root then return nil, "the player has no character yet" end
local path = found:GetFullName()
local at = found.Position
if found.CanCollide then at += Vector3.new(0, found.Size.Y / 2 + 2.5, 0) end
root:SetNetworkOwner(nil)
character:PivotTo(CFrame.new(at))
task.wait(0.5)
pcall(function() root:SetNetworkOwner(player) end)
return path`;

/** Client Luau returning where to click `target`, or nil and what there is to click. */
export const findGui = (target: string) => `
local want = ${luauString(target)}
local player = game:GetService("Players").LocalPlayer
local function visible(gui)
	while gui and not gui:IsA("PlayerGui") do
		if gui:IsA("GuiObject") and not gui.Visible then return false end
		if gui:IsA("LayerCollector") and not gui.Enabled then return false end
		gui = gui.Parent
	end
	return true
end
-- A screen's frame often shares its button's name, so a button wins.
local button, labelled, named, there = nil, nil, nil, {}
for _, gui in player.PlayerGui:GetDescendants() do
	if gui:IsA("GuiObject") and visible(gui) then
		local text = (gui:IsA("TextButton") or gui:IsA("TextLabel")) and gui.Text or nil
		if gui.Name == want and not named then named = gui end
		if text == want and not labelled then labelled = gui end
		if gui:IsA("GuiButton") then
			if (gui.Name == want or text == want) and not button then button = gui end
			table.insert(there, text and text ~= "" and text or gui.Name)
		end
	end
end
local found = button or labelled or named
if not found then return false, table.concat(there, ", ") end
local centre = found.AbsolutePosition + found.AbsoluteSize / 2 + game:GetService("GuiService"):GetGuiInset()
return true, centre.X, centre.Y
`;
