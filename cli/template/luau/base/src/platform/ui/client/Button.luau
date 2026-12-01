local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Vide = require(ReplicatedStorage.Packages.Vide)

local Sound = require(script.Parent.Parent.sound.Sound)

local create = Vide.create

-- What every button plays when pressed: a sound every Roblox client has. Put the game's own
-- uploaded click here (`rbxassetid://…`).
local CLICK_SOUND = "rbxasset://sounds/volume_slider.ogg"

export type Props = {
	text: string | () -> string,
	onClick: () -> (),
	-- Whether it can be pressed now; dimmed while it can't.
	enabled: (() -> boolean)?,
	layoutOrder: number?,
	-- The sound it plays when pressed, in the UI group: another id, or false for none.
	clickSound: (string | false)?,
}

local function always(): boolean
	return true
end

-- Vide's `create` types only the classes it lists, and UIPadding isn't one: make it directly.
local function padding(): UIPadding
	local instance = Instance.new("UIPadding")
	instance.PaddingTop = UDim.new(0, 8)
	instance.PaddingBottom = UDim.new(0, 8)
	instance.PaddingLeft = UDim.new(0, 12)
	instance.PaddingRight = UDim.new(0, 12)
	return instance
end

-- The game's button: one look for every screen.
local function Button(props: Props)
	local enabled: () -> boolean = props.enabled or always
	return create("TextButton")({
		Name = "Button",
		Size = UDim2.fromOffset(200, 48),
		LayoutOrder = props.layoutOrder,
		Text = props.text,
		TextScaled = true,
		TextColor3 = Color3.fromRGB(255, 255, 255),
		AutoButtonColor = enabled,
		BackgroundColor3 = function()
			return if enabled() then Color3.fromRGB(60, 130, 220) else Color3.fromRGB(90, 90, 90)
		end,
		Activated = function()
			if enabled() then
				if props.clickSound ~= false then
					Sound.play(props.clickSound or CLICK_SOUND, "UI")
				end
				props.onClick()
			end
		end,
		create("UICorner")({ CornerRadius = UDim.new(0, 8) }),
		padding(),
	})
end

return Button
