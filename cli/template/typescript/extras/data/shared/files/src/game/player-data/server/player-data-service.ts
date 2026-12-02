import { Modding, type OnInit, type OnStart, Service } from "@flamework/core";
import { Players } from "@rbxts/services";
import type { PlayerData } from "../shared/player-data";
import { PlayerDataNetwork } from "../shared/player-data-network";
import { gameStorage } from "./game-storage";
import { PlayerDataSender } from "./player-data-sender";
import type { OpenPlayerData, PlayerDataStorage } from "./player-data-storage";
import { clientCopy, type SavedPlayerData } from "./saved-player-data";

const events = PlayerDataNetwork.createServer({});

/**
 * Implemented by a service that sets something up for each player once their saved data has loaded:
 * Flamework finds it, and `PlayerDataService` calls `onPlayerLoaded` for each player who loads, and
 * at once for each who loaded before the service started, so there's nothing to connect or replay.
 */
export interface OnPlayerLoaded {
	onPlayerLoaded(player: Player, data: Readonly<PlayerData>): void;
}

/**
 * Each player's saved data, from when they join until they leave: it loads it, hands it to the game,
 * sends the player their copy after each change, and saves it. The game sees `PlayerData` only; the
 * server's bookkeeping in `SavedPlayerData` is `commit`'s.
 */
@Service()
export class PlayerDataService implements OnInit, OnStart {
	private readonly open = new Map<number, OpenPlayerData>();
	private readonly players = new Map<number, Player>();
	private readonly waiting = new Map<number, Array<(player: Player, data: Readonly<PlayerData>) => void>>();
	private readonly listeners = new Set<OnPlayerLoaded>();
	private storage?: PlayerDataStorage;
	private sender = new PlayerDataSender((player, data) => {
		events.changed.fire(player, data);
	});

	/** A service over other storage, such as a `MemoryStorage` in specs; it sends players nothing unless given a sender. */
	static withStorage(storage: PlayerDataStorage, sender = new PlayerDataSender(() => {})) {
		const service = new PlayerDataService();
		service.storage = storage;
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
			if (data !== undefined) {
				task.spawn(() => {
					listener.onPlayerLoaded(player, data);
				});
			}
		}
	}

	onStart() {
		// Players can join before this service starts, as in a Studio playtest.
		for (const player of Players.GetPlayers()) {
			task.spawn(() => {
				this.join(player);
			});
		}
		Players.PlayerAdded.Connect((player) => {
			this.join(player);
		});
		Players.PlayerRemoving.Connect((player) => {
			this.release(player.UserId);
		});
	}

	/** Loads a joining player's data, yielding until it has, and announces it. Kicks the player when it can't load. */
	join(player: Player) {
		const hasLeft = () => player.Parent === undefined;
		const loaded = this.load(player.UserId, hasLeft);
		if (hasLeft()) this.release(player.UserId);
		else if (!loaded) player.Kick("Your data couldn't load. Please rejoin.");
		else this.announce(player);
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

	/** Opens the player's saved data, yielding until it has loaded. False when it can't, or `cancelled` turns true first. */
	load(userId: number, cancelled: () => boolean = () => false): boolean {
		this.storage ??= gameStorage();
		const opened = this.storage.open(userId, cancelled, () => {
			if (!this.open.has(userId)) return;
			this.forget(userId);
			// Another server took the data over, so changes here would no longer save: the player rejoins
			// with the latest.
			Players.GetPlayerByUserId(userId)?.Kick("Your data was loaded on another server. Please rejoin.");
		});
		if (opened === undefined) return false;
		this.open.set(userId, opened);
		return true;
	}

	get(userId: number): Readonly<PlayerData> | undefined {
		const saved = this.open.get(userId)?.read();
		return saved === undefined ? undefined : clientCopy(saved);
	}

	/** Replaces the player's data with what `change` returns, a changed copy, and sends it to the player. False when it isn't loaded. */
	update(userId: number, change: (data: Readonly<PlayerData>) => PlayerData): boolean {
		const data = this.open.get(userId);
		if (data === undefined) return false;
		const saved = data.read();
		const current = clientCopy(saved);
		const changed = change(current);
		if (changed !== current) this.write(userId, data, { ...changed, purchaseIds: saved.purchaseIds });
		return true;
	}

	/**
	 * Changes the player's saved data, the server's bookkeeping included, then saves and yields until a
	 * completed save holds what `saved` checks for. False when their data isn't loaded or no such save
	 * completes. For what must not be lost to a crash, such as a purchase.
	 */
	commit(
		userId: number,
		change: (saved: Readonly<SavedPlayerData>) => SavedPlayerData,
		saved: (stored: Readonly<SavedPlayerData>) => boolean,
	): boolean {
		const data = this.open.get(userId);
		if (data === undefined) return false;
		const current = data.read();
		const changed = change(current);
		if (changed !== current) this.write(userId, data, changed);
		return data.save(saved);
	}

	/** Saves and lets go of a player's data, when they leave. */
	release(userId: number) {
		const data = this.open.get(userId);
		this.forget(userId);
		data?.close();
	}

	private forget(userId: number) {
		this.waiting.delete(userId);
		const player = this.players.get(userId);
		if (player !== undefined) this.sender.forget(player);
		this.players.delete(userId);
		this.open.delete(userId);
	}

	private write(userId: number, data: OpenPlayerData, saved: SavedPlayerData) {
		data.write(saved);
		const player = this.players.get(userId);
		if (player !== undefined) this.sender.queue(player, clientCopy(saved));
	}

	private announce(player: Player) {
		const data = this.get(player.UserId);
		if (data === undefined) return;
		this.players.set(player.UserId, player);
		this.sender.queue(player, data);
		const callbacks = this.waiting.get(player.UserId);
		this.waiting.delete(player.UserId);
		for (const callback of callbacks ?? []) task.spawn(callback, player, data);
		for (const listener of this.listeners) {
			task.spawn(() => {
				listener.onPlayerLoaded(player, data);
			});
		}
	}
}
