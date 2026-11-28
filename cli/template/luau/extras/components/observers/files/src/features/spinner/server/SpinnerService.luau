local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Observers = require(ReplicatedStorage.Packages.Observers)

local SpinnerService = {}

SpinnerService.SPIN_RADIANS_PER_SECOND = math.pi / 2

function SpinnerService.spin(part: BasePart, deltaTime: number)
	part.CFrame *= CFrame.Angles(0, SpinnerService.SPIN_RADIANS_PER_SECOND * deltaTime, 0)
end

function SpinnerService.start()
	local inWorkspace: { Instance } = { workspace }
	Observers.observeTag("Spinner", function(instance: Instance): (() -> ())?
		if not instance:IsA("BasePart") then
			return nil
		end
		local connection = RunService.Heartbeat:Connect(function(deltaTime)
			SpinnerService.spin(instance, deltaTime)
		end)
		return function()
			connection:Disconnect()
		end
	end, inWorkspace)
end

return SpinnerService
