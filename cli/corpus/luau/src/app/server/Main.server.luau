local ServerScriptService = game:GetService("ServerScriptService")

local services: { { start: () -> () } } = {
	require(ServerScriptService.game.playerdata.PlayerDataService),
	require(ServerScriptService.game.currency.CurrencyService),
	require(ServerScriptService.features.coinpickup.CoinPickupService),
	require(ServerScriptService.features.dailyreward.DailyRewardService),
	require(ServerScriptService.features.roundtimer.RoundTimerService),
	require(ServerScriptService.features.leaderboard.LeaderboardService),
	require(ServerScriptService.features.coinbadge.CoinBadgeService),
	require(ServerScriptService.features.spinner.SpinnerService),
}

for _, service in services do
	service.start()
end
