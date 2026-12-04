// no-spec: loads and saves through the data library; the data's own rules are tested where they live.
import { type OnStart, Service } from "@flamework/core";
import { computed, subscribe } from "@rbxts/charm";
import { server } from "@rbxts/charm-sync";
import ProfileStore from "@rbxts/profile-store";
import { Players, RunService } from "@rbxts/services";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataNetwork } from "../shared/player-data-network";
import { getPlayerData, setPlayerData } from "./player-data-state";

const profileStore = ProfileStore.New("PlayerData", DEFAULT_PLAYER_DATA);
const profiles = RunService.IsStudio() ? profileStore.Mock : profileStore;

const events = PlayerDataNetwork.createServer({});

@Service()
export class PlayerDataService implements OnStart {
	private readonly sessions = new Map<Player, ProfileStore.Profile<PlayerData>>();

	onStart() {
		server.connect((player, payloads) => events.sync.fire(player, payloads));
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
		const data = computed(() => getPlayerData(player.Name));
		const unsubscribe = subscribe(data, (value) => {
			if (value) profile.Data = value;
		});
		profile.OnSessionEnd.Connect(() => {
			unsubscribe();
			server.removeClient(player);
			setPlayerData(player.Name, undefined);
			this.sessions.delete(player);
			player.Kick("Your data was opened in another server. Please rejoin.");
		});
		if (!player.IsDescendantOf(Players)) {
			profile.EndSession();
			return;
		}
		this.sessions.set(player, profile);
		setPlayerData(player.Name, profile.Data);
		server.addSignalsToClient(player, { playerData: data });
	}
}
