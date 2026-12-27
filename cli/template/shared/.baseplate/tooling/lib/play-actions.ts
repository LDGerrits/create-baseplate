// What `mise run play` can be told to do, one argument each.
export type Action =
	| { do: "wait"; seconds: number }
	| { do: "key"; keys: string[]; seconds: number }
	| { do: "click"; target: string }
	| { do: "drag"; from: string; to: string }
	| { do: "press"; target: string }
	| { do: "move"; to: string; seconds: number }
	| { do: "release" }
	| { do: "touch"; target: string }
	| { do: "type"; text: string }
	| { do: "shot"; name: string }
	| { do: "eval"; side: "server" | "client"; source: string };

export const ACTIONS = `  "wait 2"              let 2 seconds of the game pass
  "key W 1.5"           hold a key (an Enum.KeyCode name) for 1.5 seconds; "key Space" taps it
  "key W+Space 1.5"     hold both at once
  "click Buy"           click the button or label named Buy or showing the text Buy, else the one
                        button with Buy in its text, such as Buy for 25 coins. Shop.Buy is the Buy
                        in Shop
  "click 480,270"       click a point on the screen
  "drag Knob 600,270"   press the mouse on Knob, or on a point, move it to 600,270 and let go
  "press Knob"          press the mouse on Knob, or on a point, and hold it down
  "move 600,270 1.5"    move the mouse to 600,270, or to a button, over 1.5 seconds; at once
                        without a time. Between press and release it drags
  "release"             let the mouse go where it is
  "touch Coin"          put your character on a part or model in the Workspace, firing its Touched
  "type hello"          type into the focused text box
  "shot shop"           save a picture, as build/play/shop.png: it stays until a run takes shop
                        again, while every run replaces end.png and all.png
  "server <code>"       run Luau on the server and print what it returns; it can wait
  "client <code>"       the same on the client; the client's modules that the game is using are in
                        game.Players.LocalPlayer.PlayerScripts`;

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
			const [named = "", held = "0.1", ...more] = rest.split(/\s+/);
			const keys = named.split("+");
			const time = seconds(held);
			return keys.includes("") || time === undefined || more.length > 0
				? wrong('a key and how long to hold it, as in "key W 1.5" or "key W+Space 1.5"')
				: { do: "key", keys, seconds: time };
		}
		case "click":
			return rest === "" ? wrong("name what to click") : { do: "click", target: rest };
		case "drag": {
			const [, from, to] = /^(.+?)\s+(\d+\s*,\s*\d+)$/.exec(rest) ?? [];
			return from === undefined || to === undefined
				? wrong('say from where to where, as in "drag 480,270 600,270" or "drag Knob 600,270"')
				: { do: "drag", from, to };
		}
		case "press":
			return rest === "" ? wrong("name what to press, or a point") : { do: "press", target: rest };
		case "move": {
			const [, to = rest, over = "0"] = (pointOf(rest) === undefined && /^(.+?)\s+(\d*\.?\d+)$/.exec(rest)) || [];
			const time = seconds(over);
			return to === "" || time === undefined
				? wrong('say where to, and over how many seconds, as in "move 600,270 1.5"')
				: { do: "move", to, seconds: time };
		}
		case "release":
			return rest === "" ? { do: "release" } : wrong("it lets go where the mouse is; move it there first");
		case "touch":
			return rest === "" ? wrong("name the part to touch") : { do: "touch", target: rest };
		case "type":
			return rest === "" ? wrong("say what to type") : { do: "type", text: rest };
		case "shot":
			if (rest === "all") return wrong("all.png is the picture of every shot; take another name");
			return /^[\w-]*$/.test(rest)
				? { do: "shot", name: rest || "shot" }
				: wrong("a picture's name is letters, digits, - and _");
		case "server":
		case "client": {
			if (rest === "") return wrong("give the Luau to run");
			// It would load a second module, with a state of its own, and nothing would say so.
			const [, original] = /\bStarter(Player|Character)Scripts\b/.exec(rest) ?? [];
			if (verb === "client" && original !== undefined && /\brequire\b/.test(rest)) {
				const copies = original === "Player" ? "PlayerScripts" : "Character";
				return wrong(
					`the running game doesn't use the modules in StarterPlayer, but each player's copy of them: require it from game.Players.LocalPlayer.${copies}, as \`mise run where <file>\` prints it`,
				);
			}
			return { do: "eval", side: verb, source: rest };
		}
		default:
			return wrong(`not something play can do. It can:\n${ACTIONS}`);
	}
}

/** The point `target` names, such as "480,270", if it is one. */
export function pointOf(target: string): [number, number] | undefined {
	const [, x, y] = /^(\d+)\s*,\s*(\d+)$/.exec(target) ?? [];
	return x === undefined || y === undefined ? undefined : [Number(x), Number(y)];
}

const luauString = (text: string) => `"${text.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\n")}"`;

/**
 * Luau that runs `source` and returns what it returned, or raises what it raised, written out. `source` begins
 * the first line, so its errors name its own lines.
 */
export const writtenOut = (source: string) => `local results = table.pack(pcall(function() ${source}
end))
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
if not results[1] then error(if type(results[2]) == "string" then results[2] else show(results[2], 1), 0) end
local written = {}
for i = 2, results.n do table.insert(written, show(results[i], 1)) end
return table.concat(written, ", ")`;

/** Luau returning whether `key` names an Enum.KeyCode. */
export const isKey = (key: string) => `return (pcall(function() return Enum.KeyCode[${luauString(key)}] end))`;

/** Server Luau that puts the player's character on `target`, returning the part's path, or nil and why not. */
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
if not (character and character:FindFirstChild("HumanoidRootPart")) then return nil, "the player has no character yet" end
local at = found.Position
if found.CanCollide then at += Vector3.new(0, found.Size.Y / 2 + 2.5, 0) end
character:PivotTo(CFrame.new(at))
return found:GetFullName()`;

/**
 * Client Luau returning where `target` is: true and the point, or false and what there is to click. With
 * `pressing`, a third value says why a press there would miss it: it is scrolled or cut off, off the screen, or
 * under a button or text box that isn't its own, which are what take a press from what is beneath.
 */
export const findGui = (target: string, pressing = false) => `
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
local function isNamed(gui)
	return string.sub("." .. gui:GetFullName(), -#want - 1) == "." .. want
end
-- A screen's frame often shares its button's name, so a button wins.
local button, labelled, named, containing, there = nil, nil, nil, {}, {}
for _, gui in player.PlayerGui:GetDescendants() do
	if gui:IsA("GuiObject") and visible(gui) then
		local text = (gui:IsA("TextButton") or gui:IsA("TextLabel")) and gui.Text or nil
		if isNamed(gui) and not named then named = gui end
		if text == want and not labelled then labelled = gui end
		if gui:IsA("GuiButton") then
			if (isNamed(gui) or text == want) and not button then button = gui end
			if text and string.find(string.lower(text), string.lower(want), 1, true) then table.insert(containing, gui) end
			table.insert(there, text and text ~= "" and text or gui.Name)
		end
	end
end
local found = button or labelled or named or (if #containing == 1 then containing[1] else nil)
if not found then return false, table.concat(there, ", ") end
local middle = found.AbsolutePosition + found.AbsoluteSize / 2
local centre = middle + game:GetService("GuiService"):GetGuiInset()
local function outside(point, at, size)
	return point.X < at.X or point.Y < at.Y or point.X > at.X + size.X or point.Y > at.Y + size.Y
end
-- A clear button is often laid over the drawing it presses. A backdrop over a whole screen, buttons and all, or
-- a close button in a title's way, isn't one.
local function isLaidOver(hit)
	if found:IsA("GuiButton") or not hit.Parent or not found:IsDescendantOf(hit.Parent) then return false end
	local drawing = found
	while drawing.Parent ~= hit.Parent do drawing = drawing.Parent end
	return not drawing:FindFirstChildWhichIsA("GuiButton", true)
		and hit.AbsoluteSize.X >= found.AbsoluteSize.X / 2
		and hit.AbsoluteSize.Y >= found.AbsoluteSize.Y / 2
end
local function missed()
	local frame = found.Parent
	while frame and frame:IsA("GuiObject") do
		if (frame:IsA("ScrollingFrame") or frame.ClipsDescendants) and outside(middle, frame.AbsolutePosition, frame.AbsoluteSize) then
			if not frame:IsA("ScrollingFrame") then return "is cut off by " .. frame.Name end
			local to = frame.CanvasPosition + middle - (frame.AbsolutePosition + frame.AbsoluteSize / 2)
			return string.format(
				'is scrolled out of view in %s. play has no mouse wheel: scroll it first, with "client game.Players.LocalPlayer%s.CanvasPosition = Vector2.new(%d, %d)"',
				frame.Name, string.sub(frame:GetFullName(), #player:GetFullName() + 1), math.max(0, math.round(to.X)), math.max(0, math.round(to.Y))
			)
		end
		frame = frame.Parent
	end
	if outside(centre, Vector2.zero, workspace.CurrentCamera.ViewportSize) then return "is off the screen" end
	for _, hit in player.PlayerGui:GetGuiObjectsAtPosition(middle.X, middle.Y) do
		if hit == found or hit:IsDescendantOf(found) then return nil end
		if hit:IsA("GuiButton") or hit:IsA("TextBox") then
			if found:IsDescendantOf(hit) or isLaidOver(hit) then return nil end
			local text = if hit:IsA("ImageButton") then "" else hit.Text
			return "is covered by " .. hit.Name .. (if text ~= "" and text ~= hit.Name then " (" .. text .. ")" else "")
		end
	end
	return nil
end
local why = ${pressing} and missed()
if why then return false, "", why end
return true, centre.X, centre.Y
`;
