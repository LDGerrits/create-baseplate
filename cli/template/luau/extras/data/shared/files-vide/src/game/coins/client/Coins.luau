local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Vide = require(ReplicatedStorage.Packages.Vide)
local rem = require(script.Parent.Parent.Parent.platform.ui.Rem)

local create = Vide.create

local function Coins(props: { amount: () -> number })
	return create("TextLabel")({
		Text = function()
			return `{props.amount()} coins`
		end,
		FontFace = Font.fromEnum(Enum.Font.BuilderSansBold),
		TextSize = function()
			return rem(1.5)
		end,
		TextColor3 = Color3.new(1, 1, 1),
		TextStrokeTransparency = 0.5,
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(1, 0),
		Position = function()
			return UDim2.new(1, -rem(1), 0, rem(1))
		end,
		AutomaticSize = Enum.AutomaticSize.XY,
	})
end

return Coins
