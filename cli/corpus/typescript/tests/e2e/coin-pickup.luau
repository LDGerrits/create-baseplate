return {
	Server = function(Context: any)
		Context.StartGame()
		local coins = game:GetService("CollectionService"):GetTagged("Coin")
		assert(#coins == 1, `expected one coin in the map, got {#coins}`)
	end,

	Client = function(Context: any)
		Context.StartGame()
		local player = game:GetService("Players").LocalPlayer
		local counter = Context.WaitFor("the coin counter", function()
			local leaderstats = player:FindFirstChild("leaderstats")
			return leaderstats and leaderstats:FindFirstChild("Coins")
		end)
		assert(counter.Value == 0, `expected 0, got {counter.Value}`)
	end,
}
