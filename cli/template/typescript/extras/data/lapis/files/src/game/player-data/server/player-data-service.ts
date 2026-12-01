import { Modding, type OnInit, type OnStart, Service } from "@flamework/core";
import { type Collection, createCollection, type Document, setConfig } from "@rbxts/lapis";
import DataStoreServiceMock from "@rbxts/lapis-mockdatastore";
import { Players, RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import Signal from "@rbxutil/signal";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataNetwork } from "../shared/player-data-network";
import { PlayerDataSender } from "./player-data-sender";

if (RunService.IsStudio()) setConfig({ dataStoreService: new DataStoreServiceMock() });

const validate = t.strictInterface({ coins: t.number, purchaseIds: t.array(t.string) });
const newCollection = (name: string) =>
	createCollection<PlayerData>(name, {
		defaultData: DEFAULT_PLAYER_DATA,
		validate,
		// Data saved before a field existed gets it here: add one migration per change, after the others, and never edit one that shipped.
		migrations: [(data: Omit<PlayerData, "purchaseIds">) => ({ ...data, purchaseIds: [] })],
	});
const events = PlayerDataNetwork.createServer({});

// Lapis allows one collection per name, so the game's is made once, on first use.
let gameCollection: Collection<PlayerData> | undefined;

/**
 * Implemented by a service that sets something up for each player once their saved data has loaded:
 * Flamework finds it, and `PlayerDataService` calls `onPlayerLoaded` for each player who loads, and
 * at once for each who loaded before the service started, so there's nothing to connect or replay.
 */
export interface OnPlayerLoaded {
	onPlayerLoaded(player: Player, data: Readonly<PlayerData>): void;
}

@Service()
export class PlayerDataService implements OnInit, OnStart {
	/** Fires with a player and their data once it has loaded. */
	readonly loaded = new Signal<[player: Player, data: Readonly<PlayerData>]>();

	private readonly waiting = new Map<number, Array<(player: Player, data: Readonly<PlayerData>) => void>>();
	private collection?: Collection<PlayerData>;
	private readonly documents = new Map<number, Document<PlayerData>>();
	private readonly players = new Map<number, Player>();
	private readonly listeners = new Set<OnPlayerLoaded>();
	private sender = new PlayerDataSender((player, data) => {
		events.changed.fire(player, data);
	});

	/** A service on its own collection, for specs; it sends players nothing unless given a sender. */
	static withCollection(name: string, sender = new PlayerDataSender(() => {})) {
		const service = new PlayerDataService();
		service.collection = newCollection(name);
		service.sender = sender;
		return service;
	}

	onInit() {
		Modding.onListenerAdded<OnPlayerLoaded>((listener) => {
			this.addListener(listener);
		});
		Modding.onListenerRemoved<OnPlayerLoaded>((listener) => {
			this.listeners.delete(listener);
		});
	}

	/**
	 * Calls `listener.onPlayerLoaded` for each player whose data has loaded, now, and for each who loads
	 * from now on. Flamework adds every service that implements `OnPlayerLoaded`.
	 */
	addListener(listener: OnPlayerLoaded) {
		this.listeners.add(listener);
		for (const [userId, player] of this.players) {
			const data = this.get(userId);
			if (data !== undefined)
				task.spawn(() => {
					listener.onPlayerLoaded(player, data);
				});
		}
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
		return this.load(player.UserId).then((loaded) => {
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

	/** Replaces the player's data with what `change` returns, a changed copy, and sends it to the player. False when it isn't loaded. */
	update(userId: number, change: (data: Readonly<PlayerData>) => PlayerData): boolean {
		const document = this.documents.get(userId);
		if (document === undefined) return false;
		const data = change(document.read());
		if (data === document.read()) return true;
		document.write(data);
		const player = this.players.get(userId);
		if (player !== undefined) this.sender.queue(player, document.read());
		return true;
	}

	/**
	 * Saves the player's data now. Resolves true once a save that holds the data as it is now has
	 * completed, false when it fails first. For what must not be lost to a crash, such as a purchase.
	 */
	async save(userId: number): Promise<boolean> {
		const document = this.documents.get(userId);
		if (document === undefined) return false;
		try {
			await document.save();
			return true;
		} catch (reason) {
			warn(`Player ${userId}'s data didn't save: ${tostring(reason)}`);
			return false;
		}
	}

	release(userId: number) {
		this.waiting.delete(userId);
		const player = this.players.get(userId);
		if (player !== undefined) this.sender.forget(player);
		this.players.delete(userId);
		this.documents.get(userId)?.close().catch(warn);
		this.documents.delete(userId);
	}

	private announce(player: Player) {
		const data = this.get(player.UserId);
		if (data === undefined) return;
		this.players.set(player.UserId, player);
		this.sender.queue(player, data);
		const callbacks = this.waiting.get(player.UserId);
		this.waiting.delete(player.UserId);
		this.loaded.Fire(player, data);
		for (const callback of callbacks ?? []) task.spawn(callback, player, data);
		for (const listener of this.listeners)
			task.spawn(() => {
				listener.onPlayerLoaded(player, data);
			});
	}
}
