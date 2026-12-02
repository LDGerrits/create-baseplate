import type ProfileStore from "@rbxts/profile-store";
import type { SavedPlayerData } from "./saved-player-data";

type Store = ProfileStore.Store<SavedPlayerData>["Mock"];

/**
 * Saves `saved` in the mock store for `userId`, as an earlier version of the game would have left it,
 * for a spec of a field added since: open it through `gameStorage(store)` and read
 * what `Reconcile` made of it. `saved` lacks the fields added since, so the types can't say it is a
 * `SavedPlayerData`.
 */
export function seedPlayerData(store: Store, userId: number, saved: object) {
	const profile = store.StartSessionAsync(`Player_${userId}`);
	profile.Data = saved as SavedPlayerData;
	profile.EndSession();
}
