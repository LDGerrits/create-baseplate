local ReplicatedStorage = game:GetService("ReplicatedStorage")

local React = require(ReplicatedStorage.Packages.React)

export type Props = { count: number }

local function Counter(props: Props)
	return React.createElement("TextLabel", {
		Text = `{props.count}`,
		Size = UDim2.fromOffset(120, 30),
	})
end

return Counter
