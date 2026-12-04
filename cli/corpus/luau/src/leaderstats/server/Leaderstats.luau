local Leaderstats = {}

-- Roblox lists the value objects in a player's `leaderstats` folder on the leaderboard.
function Leaderstats.set(player: Player, name: string, value: number)
	local folder = player:FindFirstChild("leaderstats") :: Folder?
	if not folder then
		local created = Instance.new("Folder")
		created.Name = "leaderstats"
		created.Parent = player
		folder = created
	end
	local stat = (folder :: Folder):FindFirstChild(name) :: IntValue?
	if not stat then
		local created = Instance.new("IntValue")
		created.Name = name
		created.Parent = folder
		stat = created
	end
	(stat :: IntValue).Value = value
end

return Leaderstats
