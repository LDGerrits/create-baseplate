return {
	Server = function(Context: any)
		Context.StartGame()
		-- The same module the game uses, so this is the server's live state.
		local PlayerDataState = (require :: any)(game:GetService("ServerScriptService").playerdata.PlayerDataState)
		local function coins(): number?
			local data = PlayerDataState.get("Bob")
			return data and data.coins
		end

		local bob = { identity = { userId = 2, name = "Bob" } }
		local first = Context.Join(bob)
		Context.WaitFor("Bob's data", coins)
		PlayerDataState.set("Bob", { coins = 50 })

		Context.Leave(first)
		Context.WaitFor("the server to let go of Bob", function()
			return coins() == nil
		end)
		Context.Join(bob)
		local saved = Context.WaitFor("Bob's saved data", coins)
		assert(saved == 50, `expected 50 coins after rejoining, got {saved}`)
	end,
}
