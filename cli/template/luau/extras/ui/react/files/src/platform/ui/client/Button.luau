local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)

local Sound = require(script.Parent.Parent.sound.Sound)

local e = React.createElement

-- What every button plays when pressed: a sound every Roblox client has. Put the game's own
-- uploaded click here (`rbxassetid://…`).
local CLICK_SOUND = "rbxasset://sounds/volume_slider.ogg"

export type Props = {
	text: string,
	onClick: () -> (),
	-- Whether it can be pressed now; dimmed while it can't.
	enabled: boolean?,
	layoutOrder: number?,
	-- The sound it plays when pressed, in the UI group: another id, or false for none.
	clickSound: (string | false)?,
}

-- The game's button: one look for every screen.
local function Button(props: Props)
	local enabled = props.enabled ~= false
	return e("TextButton", {
		Size = UDim2.fromOffset(200, 48),
		LayoutOrder = props.layoutOrder,
		Text = props.text,
		TextScaled = true,
		TextColor3 = Color3.fromRGB(255, 255, 255),
		AutoButtonColor = enabled,
		BackgroundColor3 = if enabled then Color3.fromRGB(60, 130, 220) else Color3.fromRGB(90, 90, 90),
		[React.Event.Activated] = function()
			if enabled then
				if props.clickSound ~= false then
					Sound.play(props.clickSound or CLICK_SOUND, "UI")
				end
				props.onClick()
			end
		end,
	}, {
		Corner = e("UICorner", { CornerRadius = UDim.new(0, 8) }),
		Padding = e("UIPadding", {
			PaddingTop = UDim.new(0, 8),
			PaddingBottom = UDim.new(0, 8),
			PaddingLeft = UDim.new(0, 12),
			PaddingRight = UDim.new(0, 12),
		}),
	})
end

return Button
