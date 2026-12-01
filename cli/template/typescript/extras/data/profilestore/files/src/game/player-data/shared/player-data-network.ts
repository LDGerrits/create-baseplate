import { Networking } from "@flamework/networking";
import type { PlayerData } from "./player-data";

// The client never sends player data: the server owns it.
interface ClientToServer {}

interface ServerToClient {
	/** The player's own saved data, sent once it has loaded and after each change. */
	changed(data: PlayerData): void;
}

export const PlayerDataNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
