import { Controller, type OnStart } from "@flamework/core";
import Signal from "@rbxutil/signal";
import type { PlayerData } from "../shared/player-data";
import { PlayerDataNetwork } from "../shared/player-data-network";

/** The local player's own saved data, as the server last sent it. */
@Controller()
export class PlayerDataController implements OnStart {
	/** Fires with each new copy of the player's data. */
	readonly changed = new Signal<[data: Readonly<PlayerData>]>();

	private data?: Readonly<PlayerData>;

	onStart() {
		PlayerDataNetwork.createClient({}).changed.connect((data) => {
			this.receive(data);
		});
	}

	/** The latest copy, or undefined before the first has arrived. */
	get(): Readonly<PlayerData> | undefined {
		return this.data;
	}

	/** Calls `callback` now when a copy has arrived, else once the first does. */
	whenLoaded(callback: (data: Readonly<PlayerData>) => void) {
		if (this.data !== undefined) {
			callback(this.data);
			return;
		}
		this.changed.Once(callback);
	}

	/** Takes a copy from the server. */
	receive(data: Readonly<PlayerData>) {
		this.data = data;
		this.changed.Fire(data);
	}
}
