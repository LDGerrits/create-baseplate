import { Networking } from "@flamework/networking";

interface ClientToServer {}

interface ServerToClient {
	// Flamework can't build a type guard for charm-sync's payloads, so they travel untyped.
	sync(payloads: unknown[]): void;
}

export const PlayerDataNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
