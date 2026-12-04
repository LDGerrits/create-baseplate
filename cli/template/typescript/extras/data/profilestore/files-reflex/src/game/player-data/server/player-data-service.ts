// no-spec: loads and saves through the data library; the data's own rules are tested where they live.
import { type OnStart, Service } from "@flamework/core";
import ProfileStore from "@rbxts/profile-store";
import { Players, RunService } from "@rbxts/services";
import { store } from "../../store/server/store";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { selectPlayerData } from "../shared/player-data-slice";

const profileStore = ProfileStore.New("PlayerData", DEFAULT_PLAYER_DATA);
const profiles = RunService.IsStudio() ? profileStore.Mock : profileStore;

@Service()
export class PlayerDataService implements OnStart {
	private readonly sessions = new Map<Player, ProfileStore.Profile<PlayerData>>();

	onStart() {
		Players.PlayerAdded.Connect((player) => this.load(player));
		Players.PlayerRemoving.Connect((player) => this.sessions.get(player)?.EndSession());
		for (const player of Players.GetPlayers()) task.spawn(() => this.load(player));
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
		const unsubscribe = store.subscribe(selectPlayerData(player.Name), (data) => {
			if (data) profile.Data = data;
		});
		profile.OnSessionEnd.Connect(() => {
			unsubscribe();
			store.closePlayerData(player.Name);
			this.sessions.delete(player);
			player.Kick("Your data was opened in another server. Please rejoin.");
		});
		if (!player.IsDescendantOf(Players)) {
			profile.EndSession();
			return;
		}
		this.sessions.set(player, profile);
		store.loadPlayerData(player.Name, profile.Data);
	}
}
