import { Networking } from "@flamework/networking";

interface ClientToServer {
	/** Asks for today's bonus. The server decides; the player's data shows the answer. */
	claim(): void;
}

// The server answers through the player's data, which it sends after each change.
interface ServerToClient {}

export const DailyBonusNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
