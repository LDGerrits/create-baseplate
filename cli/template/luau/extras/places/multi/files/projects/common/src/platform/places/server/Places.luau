local AssetService = game:GetService("AssetService")
local TeleportService = game:GetService("TeleportService")

-- Retries as Roblox's guide to teleports advises: a failed call a few times, a second apart, and a
-- teleport that started but failed (TeleportInitFailed) again, after longer when the place was flooded.
local ATTEMPTS = 5
local RETRY_DELAY = 1
local FLOOD_DELAY = 15

export type FailedTeleport = (
	player: Player,
	result: Enum.TeleportResult,
	message: string,
	placeId: number,
	options: TeleportOptions?
) -> ()

-- What the module needs from Roblox; a spec gives its own with `Places.useRoblox`, since ree has neither service.
export type Roblox = {
	gamePlaces: () -> Pages,
	teleport: (placeId: number, players: { Player }, options: TeleportOptions?) -> TeleportAsyncResult,
	onTeleportFailed: (handler: FailedTeleport) -> (),
	wait: (seconds: number) -> (),
}

local roblox: Roblox = {
	gamePlaces = function()
		return AssetService:GetGamePlacesAsync() :: Pages
	end,
	teleport = function(placeId, players, options)
		return TeleportService:TeleportAsync(placeId, players, options)
	end,
	onTeleportFailed = function(handler)
		TeleportService.TeleportInitFailed:Connect(handler)
	end,
	wait = function(seconds)
		task.wait(seconds)
	end,
}

local ids: { [string]: number }? = nil
local listening = false
-- Weak keys, so a player who left is forgotten.
-- The players this module is teleporting, and how often it has sent each again: only these are retried.
local retries: { [Player]: number } = setmetatable({}, { __mode = "k" }) :: any -- a table with a metatable has another type

local Places = {}

function Places.useRoblox(given: Roblox)
	roblox = given
end

local function readIds(): { [string]: number }
	local found: { [string]: number } = {}
	local pages = roblox.gamePlaces()
	while true do
		for _, place in pages:GetCurrentPage() do
			found[place.Name] = place.PlaceId
		end
		if pages.IsFinished then
			break
		end
		pages:AdvanceToNextPageAsync()
	end
	return found
end

-- Reading the places is a web call, which can fail for a moment: tried as often as a teleport.
local function loadIds(): { [string]: number }
	local problem = ""
	for attempt = 1, ATTEMPTS do
		local ok, result = pcall(readIds)
		if ok then
			return result
		end
		problem = tostring(result)
		if attempt < ATTEMPTS then
			roblox.wait(RETRY_DELAY)
		end
	end
	error(`Couldn't read the experience's places, {ATTEMPTS} times: {problem}`, 3)
end

-- The ID of the experience's place with this name. Each place has another ID in each experience it is
-- published to (dev, stable, prod), so look it up rather than write it down. The name is the one the
-- place has in the experience, set in its settings on the Creator Hub, which must be its folder's name
-- in projects/ in every one of them. The places are read once, on the first lookup, which errors when
-- they can't be read.
function Places.idOf(name: string): number
	local known = ids or loadIds()
	ids = known
	local id = known[name]
	if id == nil then
		local names = {}
		for placeName in known do
			table.insert(names, `"{placeName}"`)
		end
		table.sort(names)
		error(
			`No place named "{name}" in this experience; it has {table.concat(names, ", ")}. Name each place in the experience's settings after its folder in projects/.`,
			2
		)
	end
	return id
end

local function teleportTo(placeId: number, players: { Player }, options: TeleportOptions?): TeleportAsyncResult?
	local problem = ""
	for attempt = 1, ATTEMPTS do
		local ok, result = pcall(roblox.teleport, placeId, players, options)
		if ok then
			return result
		end
		problem = tostring(result)
		if attempt < ATTEMPTS then
			roblox.wait(RETRY_DELAY)
		end
	end
	warn(`Teleport to place {placeId} failed {ATTEMPTS} times: {problem}`)
	return nil
end

local function retryFailedTeleport(
	player: Player,
	result: Enum.TeleportResult,
	message: string,
	placeId: number,
	options: TeleportOptions?
)
	local sent = retries[player]
	if sent == nil then
		return
	end
	if result ~= Enum.TeleportResult.Flooded and result ~= Enum.TeleportResult.Failure then
		retries[player] = nil
		warn(`Teleport of {player.Name} failed ({result.Name}): {message}`)
		return
	end
	local tries = sent + 1
	if tries > ATTEMPTS then
		retries[player] = nil
		warn(`Teleport of {player.Name} failed {ATTEMPTS} times: {message}`)
		return
	end
	retries[player] = tries
	roblox.wait(if result == Enum.TeleportResult.Flooded then FLOOD_DELAY else RETRY_DELAY)
	teleportTo(placeId, { player }, options)
end

-- Sends players to the experience's place with this name, retrying a failed teleport. Returns the
-- teleport's result, or nil when every attempt failed; errors like `idOf`. Call it on the server.
function Places.teleport(players: { Player }, name: string, options: TeleportOptions?): TeleportAsyncResult?
	local placeId = Places.idOf(name)
	if not listening then
		listening = true
		roblox.onTeleportFailed(retryFailedTeleport)
	end
	for _, player in players do
		retries[player] = 0
	end
	return teleportTo(placeId, players, options)
end

return Places
