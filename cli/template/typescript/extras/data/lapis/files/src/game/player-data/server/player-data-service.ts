import { type OnStart, Service } from "@flamework/core";
import Signal from "@rbxutil/signal";
import { type Collection, createCollection, type Document, setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { Players, RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "./player-data";

if (RunService.IsStudio()) setConfig({ dataStoreService: new DataStoreServiceMock() });

const validate = t.strictInterface({ coins: t.number });
const newCollection = (name: string) =>
	createCollection<PlayerData>(name, { defaultData: DEFAULT_PLAYER_DATA, validate });

// Lapis allows one collection per name, so the game's is made once, on first use.
let gameCollection: Collection<PlayerData> | undefined;

@Service()
export class PlayerDataService implements OnStart {
	/** Fires with a player and their data once it has loaded. */
	readonly loaded = new Signal<[player: Player, data: Readonly<PlayerData>]>();

	private readonly waiting = new Map<number, Array<(player: Player, data: Readonly<PlayerData>) => void>>();
	private collection?: Collection<PlayerData>;
	private readonly documents = new Map<number, Document<PlayerData>>();

	static withCollection(name: string) {
		const service = new PlayerDataService();
		service.collection = newCollection(name);
		return service;
	}

	onStart() {
		// Players can join before this service starts, as in a Studio playtest.
		for (const player of Players.GetPlayers()) this.join(player).catch(warn);
		Players.PlayerAdded.Connect((player) => {
			this.join(player).catch(warn);
		});
		Players.PlayerRemoving.Connect((player) => {
			this.release(player.UserId);
		});
	}

	/** Loads a joining player's data, and announces it once it has. Kicks the player when it can't load. */
	join(player: Player) {
		return this.load(player.UserId)
			.then((loaded) => {
				const hasLeft = player.Parent === undefined;
				if (hasLeft) this.release(player.UserId);
				else if (!loaded) player.Kick("Your data couldn't load. Please rejoin.");
				else this.announce(player);
			});
	}

	/** Calls `callback` now when the player's data has loaded, else once it does. It doesn't run if the player leaves first. */
	whenLoaded(player: Player, callback: (player: Player, data: Readonly<PlayerData>) => void) {
		const data = this.get(player.UserId);
		if (data !== undefined) {
			callback(player, data);
			return;
		}
		const callbacks = this.waiting.get(player.UserId) ?? [];
		callbacks.push(callback);
		this.waiting.set(player.UserId, callbacks);
	}

	async load(userId: number): Promise<boolean> {
		try {
			this.collection ??= gameCollection ??= newCollection("PlayerData");
			const document = await this.collection.load(`Player_${userId}`, [userId]);
			this.documents.set(userId, document);
			return true;
		} catch (reason) {
			warn(`Player ${userId}'s data didn't load: ${tostring(reason)}`);
			return false;
		}
	}

	get(userId: number): Readonly<PlayerData> | undefined {
		return this.documents.get(userId)?.read();
	}

	update(userId: number, change: (data: Readonly<PlayerData>) => PlayerData): boolean {
		const document = this.documents.get(userId);
		if (document === undefined) return false;
		document.write(change(document.read()));
		return true;
	}

	release(userId: number) {
		this.waiting.delete(userId);
		this.documents.get(userId)?.close().catch(warn);
		this.documents.delete(userId);
	}

	private announce(player: Player) {
		const data = this.get(player.UserId);
		if (data === undefined) return;
		const callbacks = this.waiting.get(player.UserId);
		this.waiting.delete(player.UserId);
		this.loaded.Fire(player, data);
		for (const callback of callbacks ?? []) task.spawn(callback, player, data);
	}
}
