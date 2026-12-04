// no-spec: loads and saves through the data library; the data's own rules are tested where they live.
import { type OnStart, Service } from "@flamework/core";
import { createCollection, type Document, setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { Players, RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";

if (RunService.IsStudio()) setConfig({ dataStoreService: new DataStoreServiceMock() });

const collection = createCollection("PlayerData", {
	defaultData: DEFAULT_PLAYER_DATA,
	validate: t.strictInterface({ coins: t.number }),
});

interface Session {
	readonly document: Document<PlayerData>;
	readonly coins: IntValue;
}

@Service()
export class PlayerDataService implements OnStart {
	private readonly sessions = new Map<Player, Session>();

	onStart() {
		Players.PlayerAdded.Connect((player) => this.load(player));
		Players.PlayerRemoving.Connect((player) => {
			this.sessions.get(player)?.document.close().catch(warn);
		});
		for (const player of Players.GetPlayers()) task.spawn(() => this.load(player));
	}

	update(player: Player, update: (data: PlayerData) => PlayerData) {
		const session = this.sessions.get(player);
		if (!session) return;
		const data = update(session.document.read());
		session.document.write(data);
		session.coins.Value = data.coins;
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
		document.beforeClose(() => this.sessions.delete(player));
		this.sessions.set(player, { document, coins: leaderstat(player, document.read().coins) });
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
