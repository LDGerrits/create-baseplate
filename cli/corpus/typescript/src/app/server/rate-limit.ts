import type { Networking } from "@flamework/networking";
import { Players } from "@rbxts/services";

export function rateLimit<I extends readonly unknown[]>(seconds: number): Networking.EventMiddleware<I> {
	const last = new Map<Player, number>();
	Players.PlayerRemoving.Connect((player) => last.delete(player));
	return (processNext) =>
		(player, ...args) => {
			if (player === undefined || os.clock() - (last.get(player) ?? -math.huge) < seconds) return;
			last.set(player, os.clock());
			return processNext(player, ...args);
		};
}
