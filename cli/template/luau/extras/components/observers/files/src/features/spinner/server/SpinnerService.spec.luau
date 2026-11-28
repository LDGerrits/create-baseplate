local ReplicatedStorage = game:GetService("ReplicatedStorage")

local JestGlobals = require(ReplicatedStorage.DevPackages.JestGlobals)
local SpinnerService = require(script.Parent.SpinnerService)
local describe = JestGlobals.describe
local expect = JestGlobals.expect
local it = JestGlobals.it

describe("SpinnerService", function()
	it("turns a part by its speed times the time", function()
		local part = Instance.new("Part")

		SpinnerService.spin(part, 1)

		-- A quarter turn about the up axis: looking along -Z becomes looking along -X.
		expect(part.CFrame.LookVector.X).toBeCloseTo(-1)
	end)
end)
