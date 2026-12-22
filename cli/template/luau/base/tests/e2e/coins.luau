-- A test runs on simulated time: a minute passes at once.
return {
	Server = function(Context: any)
		Context.StartGame()
		-- The same module the game uses, so this is the server's live state.
		local PlayerDataState = (require :: any)(game:GetService("ServerScriptService").playerdata.PlayerDataState)

		-- The client below is the player Tester. Bob has more coins, which Tester's screen shouldn't show.
		Context.Join({ identity = { userId = 2, name = "Bob" } })
		local data = table.clone(Context.WaitFor("Bob's data", function()
			return PlayerDataState.get("Bob")
		end))
		data.coins = 100
		PlayerDataState.set("Bob", data)
	end,

	Client = function(Context: any)
		Context.StartGame()
		local screen = game:GetService("Players").LocalPlayer.PlayerGui
		local function coins(): string?
			local amount = screen:FindFirstChild("Amount", true) :: TextLabel?
			return amount and amount.Text
		end

		Context.WaitFor("no coins on the screen", function()
			return coins() == "0"
		end)
		Context.WaitFor("the minute's coin", function()
			return coins() == "1"
		end, 90)
	end,
}
