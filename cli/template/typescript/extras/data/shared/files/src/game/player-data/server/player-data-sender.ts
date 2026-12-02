import { RunService } from "@rbxts/services";
import type { PlayerData } from "../shared/player-data";

type Send = (player: Player, data: Readonly<PlayerData>) => void;

/** Sends each player the latest copy of their data, at most once a frame however often it changes. */
export class PlayerDataSender {
	private readonly unsent = new Map<Player, Readonly<PlayerData>>();
	private scheduled = false;

	constructor(
		private readonly send: Send,
		private readonly nextFrame: (callback: () => void) => void = (callback) => {
			RunService.Heartbeat.Once(callback);
		},
	) {}

	queue(player: Player, data: Readonly<PlayerData>) {
		this.unsent.set(player, data);
		if (this.scheduled) return;
		this.scheduled = true;
		this.nextFrame(() => {
			this.flush();
		});
	}

	forget(player: Player) {
		this.unsent.delete(player);
	}

	private flush() {
		this.scheduled = false;
		for (const [player, data] of this.unsent) this.send(player, data);
		this.unsent.clear();
	}
}
