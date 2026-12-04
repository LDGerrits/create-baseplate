// no-spec: loads and saves through the data library; the data's own rules are tested where they live.
import { type OnStart, Service } from "@flamework/core";
import { createCollection, type Document, setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { Players, RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import { store } from "../../store/server/store";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { selectPlayerData } from "../shared/player-data-slice";

if (RunService.IsStudio()) setConfig({ dataStoreService: new DataStoreServiceMock() });

const collection = createCollection("PlayerData", {
	defaultData: DEFAULT_PLAYER_DATA,
	validate: t.strictInterface({ coins: t.number }),
});

@Service()
export class PlayerDataService implements OnStart {
	private readonly documents = new Map<Player, Document<PlayerData>>();

	onStart() {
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
		const unsubscribe = store.subscribe(selectPlayerData(player.Name), (data) => {
			if (data) document.write(data);
		});
		document.beforeClose(() => {
			unsubscribe();
			store.closePlayerData(player.Name);
			this.documents.delete(player);
		});
		this.documents.set(player, document);
		store.loadPlayerData(player.Name, document.read());
	}
}
