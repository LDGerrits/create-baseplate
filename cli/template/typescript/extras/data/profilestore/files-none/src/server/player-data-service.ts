// no-spec: loads and saves through the data library; the data's own rules are tested where they live.
import { type OnStart, Service } from "@flamework/core";
import ProfileStore from "@rbxts/profile-store";
import { Players, RunService } from "@rbxts/services";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";

const profileStore = ProfileStore.New("PlayerData", DEFAULT_PLAYER_DATA);
const profiles = RunService.IsStudio() ? profileStore.Mock : profileStore;

interface Session {
	readonly profile: ProfileStore.Profile<PlayerData>;
	readonly coins: IntValue;
}

@Service()
export class PlayerDataService implements OnStart {
	private readonly sessions = new Map<Player, Session>();

	onStart() {
		Players.PlayerAdded.Connect((player) => this.load(player));
		Players.PlayerRemoving.Connect((player) => this.sessions.get(player)?.profile.EndSession());
		for (const player of Players.GetPlayers()) task.spawn(() => this.load(player));
	}

	update(player: Player, update: (data: PlayerData) => PlayerData) {
		const session = this.sessions.get(player);
		if (!session) return;
		session.profile.Data = update(session.profile.Data);
		session.coins.Value = session.profile.Data.coins;
	}

	private load(player: Player) {
		// StartSessionAsync returns nil when the session can't start or is cancelled, though its types say otherwise.
		const profile = profiles.StartSessionAsync(`Player_${player.UserId}`, {
			Cancel: () => !player.IsDescendantOf(Players),
		}) as ProfileStore.Profile<PlayerData> | undefined;
		if (profile === undefined) {
			player.Kick("Your data didn't load. Please rejoin.");
			return;
		}
		profile.AddUserId(player.UserId);
		profile.Reconcile();
		profile.OnSessionEnd.Connect(() => {
			this.sessions.delete(player);
			player.Kick("Your data was opened in another server. Please rejoin.");
		});
		if (!player.IsDescendantOf(Players)) {
			profile.EndSession();
			return;
		}
		this.sessions.set(player, { profile, coins: leaderstat(player, profile.Data.coins) });
	}
}

function leaderstat(player: Player, coins: number) {
	const leaderstats = new Instance("Folder");
	leaderstats.Name = "leaderstats";
	const value = new Instance("IntValue");
	value.Name = "Coins";
	value.Value = coins;
	value.Parent = leaderstats;
	leaderstats.Parent = player;
	return value;
}
