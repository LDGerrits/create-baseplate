local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Vide = require(ReplicatedStorage.Packages.Vide)
local rem = require(script.Parent.Parent.ui.Rem)

local create = Vide.create

local GOLD = Color3.fromRGB(255, 196, 40)
local GOLD_EDGE = Color3.fromRGB(184, 128, 0)

local function Coins(props: { amount: () -> number })
	return create("Frame")({
		Name = "Coins",
		AnchorPoint = Vector2.new(1, 1),
		Position = function()
			return UDim2.new(1, -rem(1.5), 1, -rem(1.5))
		end,
		AutomaticSize = Enum.AutomaticSize.XY,
		BackgroundColor3 = Color3.fromRGB(16, 18, 22),
		BackgroundTransparency = 0.35,

		create("UICorner")({
			CornerRadius = function()
				return UDim.new(0, rem(0.75))
			end,
		}),
		create("UIPadding")({
			PaddingTop = function()
				return UDim.new(0, rem(0.5))
			end,
			PaddingBottom = function()
				return UDim.new(0, rem(0.5))
			end,
			PaddingLeft = function()
				return UDim.new(0, rem(0.75))
			end,
			PaddingRight = function()
				return UDim.new(0, rem(1))
			end,
		}),
		create("UIListLayout")({
			FillDirection = Enum.FillDirection.Horizontal,
			SortOrder = Enum.SortOrder.LayoutOrder,
			VerticalAlignment = Enum.VerticalAlignment.Center,
			Padding = function()
				return UDim.new(0, rem(0.5))
			end,
		}),

		create("Frame")({
			Name = "Coin",
			LayoutOrder = 1,
			Size = function()
				return UDim2.fromOffset(rem(2), rem(2))
			end,
			BackgroundColor3 = GOLD,

			create("UICorner")({ CornerRadius = UDim.new(1, 0) }),
			create("UIStroke")({
				Color = GOLD_EDGE,
				Thickness = function()
					return rem(0.2)
				end,
			}),
		}),
		create("TextLabel")({
			Name = "Amount",
			LayoutOrder = 2,
			Text = function()
				return tostring(props.amount())
			end,
			FontFace = Font.fromEnum(Enum.Font.BuilderSansBold),
			TextSize = function()
				return rem(2.75)
			end,
			TextColor3 = Color3.new(1, 1, 1),
			BackgroundTransparency = 1,
			AutomaticSize = Enum.AutomaticSize.XY,
		}),
	})
end

return Coins
