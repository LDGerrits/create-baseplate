import ProfileStore from "@rbxts/profile-store";
import { RunService } from "@rbxts/services";
import type { PlayerDataStorage } from "./player-data-storage";
import { DEFAULT_SAVED_PLAYER_DATA, type SavedPlayerData } from "./saved-player-data";

type Store = ProfileStore.Store<SavedPlayerData>["Mock"];
type Profile = ProfileStore.Profile<SavedPlayerData>;

const STORE = ProfileStore.New("PlayerData", DEFAULT_SAVED_PLAYER_DATA);

/** Players' data in ProfileStore: the game's store (its mock in Studio), or a spec's own. */
export function gameStorage(store: Store = RunService.IsStudio() ? STORE.Mock : STORE): PlayerDataStorage {
	// The service calls these as methods, so they're written as methods, not arrow functions.
	return {
		open(userId, cancelled, onLost) {
			// The types say a profile always comes back, but it's nil when the session can't start or is cancelled.
			const profile = store.StartSessionAsync(`Player_${userId}`, { Cancel: cancelled }) as Profile | undefined;
			if (profile === undefined) return undefined;
			profile.AddUserId(userId);
			profile.Reconcile();
			let closing = false;
			profile.OnSessionEnd.Connect(() => {
				if (!closing) onLost();
			});
			return {
				read() {
					return profile.Data;
				},
				write(data) {
					profile.Data = data;
				},
				save(holds) {
					return saveUntil(profile, holds);
				},
				close() {
					closing = true;
					profile.EndSession();
				},
			};
		},
	};
}

/** Saves the profile now, and yields until the store holds a save that `holds` accepts: false when the session ends or a save fails first. */
function saveUntil(profile: Profile, holds: (saved: Readonly<SavedPlayerData>) => boolean): boolean {
	if (!profile.IsActive()) return false;
	if (holds(profile.LastSavedData)) return true;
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
			if (holds(data)) finish(true);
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
