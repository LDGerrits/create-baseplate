import { Modding, type OnInit, type OnStart, Service } from "@flamework/core";
import ProfileStore from "@rbxts/profile-store";
import { Players, RunService } from "@rbxts/services";
import Signal from "@rbxutil/signal";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataNetwork } from "../shared/player-data-network";
import { PlayerDataSender } from "./player-data-sender";

type Store = ProfileStore.Store<PlayerData>["Mock"];
type Profile = ProfileStore.Profile<PlayerData>;

const STORE = ProfileStore.New("PlayerData", DEFAULT_PLAYER_DATA);
const events = PlayerDataNetwork.createServer({});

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
	private readonly profiles = new Map<number, Profile>();
	private readonly players = new Map<number, Player>();
	private readonly listeners = new Set<OnPlayerLoaded>();

	private store: Store = RunService.IsStudio() ? STORE.Mock : STORE;
	private sender = new PlayerDataSender((player, data) => {
		events.changed.fire(player, data);
	});

	/** A service on its own store, for specs; it sends players nothing unless given a sender. */
	static withStore(store: Store, sender = new PlayerDataSender(() => {})) {
		const service = new PlayerDataService();
		service.store = store;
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
		for (const player of Players.GetPlayers())
			task.spawn(() => {
				this.join(player);
			});
		Players.PlayerAdded.Connect((player) => {
			this.join(player);
		});
		Players.PlayerRemoving.Connect((player) => {
			this.release(player.UserId);
		});
	}

	/** Loads a joining player's data, and announces it once it has. Kicks the player when it can't load. */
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

	load(userId: number, cancel: () => boolean = () => false): boolean {
		// The types say a profile always comes back, but it's nil when the session can't start or is cancelled.
		const profile = this.store.StartSessionAsync(`Player_${userId}`, { Cancel: cancel }) as Profile | undefined;
		if (profile === undefined) return false;
		profile.AddUserId(userId);
		profile.Reconcile();
		profile.OnSessionEnd.Connect(() => {
			const releasedHere = this.profiles.get(userId) !== profile;
			if (releasedHere) return;
			this.profiles.delete(userId);
			// The session ended without a release, as when another server took it: the player's
			// changes would no longer save, so they rejoin with the latest data.
			Players.GetPlayerByUserId(userId)?.Kick("Your data was loaded on another server. Please rejoin.");
		});
		this.profiles.set(userId, profile);
		return true;
	}

	get(userId: number): Readonly<PlayerData> | undefined {
		return this.profiles.get(userId)?.Data;
	}

	/** Replaces the player's data with what `change` returns, a changed copy, and sends it to the player. False when it isn't loaded. */
	update(userId: number, change: (data: Readonly<PlayerData>) => PlayerData): boolean {
		const profile = this.profiles.get(userId);
		if (profile === undefined) return false;
		const data = change(profile.Data);
		if (data === profile.Data) return true;
		profile.Data = data;
		const player = this.players.get(userId);
		if (player !== undefined) this.sender.queue(player, data);
		return true;
	}

	/**
	 * Saves the player's data now, and waits until the store holds a save that `saved` accepts. False
	 * when the session ends or a save fails first. For what must not be lost to a crash, such as a purchase.
	 */
	save(userId: number, saved: (data: Readonly<PlayerData>) => boolean): boolean {
		const profile = this.profiles.get(userId);
		if (profile === undefined || !profile.IsActive()) return false;
		if (saved(profile.LastSavedData)) return true;
		let result = undefined as boolean | undefined;
		let waiting: thread | undefined;
		const connections: Array<{ Disconnect(): void }> = [];
		const finish = (value: boolean) => {
			if (result !== undefined) return;
			result = value;
			for (const connection of connections) connection.Disconnect();
			if (waiting !== undefined) task.spawn(waiting);
		};
		connections.push(
			profile.OnAfterSave.Connect((data) => {
				if (saved(data)) finish(true);
			}),
			profile.OnSessionEnd.Connect(() => {
				finish(false);
			}),
			ProfileStore.OnError.Connect((_, store, key) => {
				if (store === profile.ProfileStore.Name && key === profile.Key) finish(false);
			}),
		);
		profile.Save();
		if (result === undefined) {
			waiting = coroutine.running();
			coroutine.yield();
		}
		return result === true;
	}

	release(userId: number) {
		this.waiting.delete(userId);
		const player = this.players.get(userId);
		if (player !== undefined) this.sender.forget(player);
		this.players.delete(userId);
		const profile = this.profiles.get(userId);
		this.profiles.delete(userId);
		profile?.EndSession();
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
