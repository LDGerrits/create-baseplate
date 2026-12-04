local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)
local Rem = require(script.Parent.Parent.Parent.platform.ui.Rem)

local function Coins(props: { amount: number })
	local rem = Rem.useRem()
	return React.createElement("TextLabel", {
		Text = `{props.amount} coins`,
		FontFace = Font.fromEnum(Enum.Font.BuilderSansBold),
		TextSize = rem(1.5),
		TextColor3 = Color3.new(1, 1, 1),
		TextStrokeTransparency = 0.5,
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(1, 0),
		Position = UDim2.new(1, -rem(1), 0, rem(1)),
		AutomaticSize = Enum.AutomaticSize.XY,
	})
end

return Coins
