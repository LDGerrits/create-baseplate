// no-spec: loads and saves through the data library; the data's own rules are tested where they live.
import { type OnStart, Service } from "@flamework/core";
import { computed, subscribe } from "@rbxts/charm";
import { server } from "@rbxts/charm-sync";
import { createCollection, type Document, setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { Players, RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataNetwork } from "../shared/player-data-network";
import { getPlayerData, setPlayerData } from "./player-data-state";

if (RunService.IsStudio()) setConfig({ dataStoreService: new DataStoreServiceMock() });

const collection = createCollection("PlayerData", {
	defaultData: DEFAULT_PLAYER_DATA,
	validate: t.strictInterface({ coins: t.number }),
});

const events = PlayerDataNetwork.createServer({});

@Service()
export class PlayerDataService implements OnStart {
	private readonly documents = new Map<Player, Document<PlayerData>>();

	onStart() {
		server.connect((player, payloads) => events.sync.fire(player, payloads));
		Players.PlayerAdded.Connect((player) => this.load(player));
		Players.PlayerRemoving.Connect((player) => {
			this.documents.get(player)?.close().catch(warn);
		});
		for (const player of Players.GetPlayers()) task.spawn(() => this.load(player));
	}

	private load(player: Player) {
		const [loaded, document] = collection.load(`Player_${player.UserId}`, [player.UserId]).await();
		if (!loaded) {
			player.Kick("Your data didn't load. Please rejoin.");
			return;
		}
		if (!player.IsDescendantOf(Players)) {
			document.close().catch(warn);
			return;
		}
		const data = computed(() => getPlayerData(player.Name));
		const unsubscribe = subscribe(data, (value) => {
			if (value) document.write(value);
		});
		document.beforeClose(() => {
			unsubscribe();
			server.removeClient(player);
			setPlayerData(player.Name, undefined);
			this.documents.delete(player);
		});
		this.documents.set(player, document);
		setPlayerData(player.Name, document.read());
		server.addSignalsToClient(player, { playerData: data });
	}
}
