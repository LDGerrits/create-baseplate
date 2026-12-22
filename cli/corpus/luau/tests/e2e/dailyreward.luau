return {
	Server = function(Context: any)
		Context.StartGame()
	end,

	Client = function(Context: any)
		local function remote(name: string): RemoteEvent
			return Context.WaitFor(`the dailyReward.{name} remote`, function()
				return game:GetService("ReplicatedStorage"):FindFirstChild(`dailyReward.{name}`, true)
			end)
		end

		local values = {}
		remote("changed").OnClientEvent:Connect(function(value)
			table.insert(values, value)
		end)
		remote("request"):FireServer()
		Context.WaitFor("the server's answer", function()
			return #values >= 1
		end)
		assert(values[1] == 0, `expected 0, got {values[1]}`)
	end,
}
